"""Menu ingestion graph nodes."""

import time
import json
from datetime import date, timedelta
from typing import Any, Literal, Protocol, TypeVar

from langchain_core.messages import HumanMessage
from langchain_core.messages.base import BaseMessage
from langgraph.types import interrupt
from pydantic import BaseModel

from db import FoodDBProtocol
from ingestion.schemas import (
    Choice,
    Estimates,
    Extraction,
    IngestState,
    ProposalItem,
)
from ingestion.validate import check_estimate


OutputModel = TypeVar("OutputModel", bound=BaseModel)


class StructuredRunnable(Protocol[OutputModel]):
    def invoke(self, input: Any) -> OutputModel: ...


class StructuredLLM(Protocol):
    def with_structured_output(
        self, schema: type[OutputModel]
    ) -> StructuredRunnable[OutputModel]: ...


_DAY_OFFSETS: dict[str, int] = {
    "monday": 0,
    "tuesday": 1,
    "wednesday": 2,
    "thursday": 3,
    "friday": 4,
    "saturday": 5,
    "sunday": 6,
}


def key_of(name: str) -> str:
    """Normalize a food name for deduplication and state lookup."""
    return " ".join(name.lower().split())


class IngestionNodes:
    """Data and language-model operations used by the ingestion graph."""

    def __init__(
        self,
        llm: StructuredLLM,
        db: FoodDBProtocol,
        fast_llm: StructuredLLM | None = None,
    ) -> None:
        self.llm = llm
        self.fast_llm = fast_llm or llm
        self.db = db

    @staticmethod
    def _is_retryable(exc: Exception) -> bool:
        """Identify transient rate-limit errors across common provider SDKs."""
        message = f"{type(exc).__name__} {exc}".lower()
        if any(
            marker in message
            for marker in (
                "429",
                "rate limit",
                "ratelimit",
                "resourceexhausted",
                "resource_exhausted",
                "resource exhausted",
                "too many requests",
            )
        ):
            return True
        response = getattr(exc, "response", None)
        return (
            getattr(exc, "status_code", None) == 429
            or getattr(response, "status_code", None) == 429
        )

    @staticmethod
    def _call(
        structured_llm: StructuredRunnable[OutputModel],
        messages: str | list[BaseMessage],
    ) -> OutputModel:
        """Invoke a structured model, retrying rate limits with backoff."""
        for attempt in range(4):
            try:
                started_at = time.perf_counter()
                try:
                    return structured_llm.invoke(messages)
                finally:
                    duration_ms = int((time.perf_counter() - started_at) * 1000)
                    print(
                        json.dumps(
                            {
                                "event": "llm_call",
                                "duration_ms": duration_ms,
                                "attempt": attempt + 1,
                            }
                        ),
                        flush=True,
                    )
            except Exception as exc:
                if attempt == 3 or not IngestionNodes._is_retryable(exc):
                    raise
                time.sleep(2**(attempt + 1))
        raise RuntimeError("Structured LLM call exhausted retries")

    def load_meal_types(self, state: IngestState) -> dict[str, Any]:
        """Load configured meal types for the organization."""
        return {"meal_types": self.db.get_meal_types(state["org_id"])}

    def extract(self, state: IngestState) -> dict[str, Any]:
        """Extract one dish per row from menu text or an image."""
        allowed_types = "\n".join(
            f"- {meal_type['name']}" for meal_type in state["meal_types"]
        )
        prompt = (
            "Extract every dish from this menu, with exactly one dish per row. "
            "Use the meal type names EXACTLY as listed below. Normalize day "
            "names to Monday through Sunday. Split combined dishes into "
            "separate rows (for example, 'Dal & Rice' becomes two rows). "
            "Ignore headings, prices, and notes. If the menu has no day, use "
            "Monday.\n\n"
            "Allowed meal types (use EXACTLY these names):\n"
            f"{allowed_types}"
        )
        if state.get("image_b64"):
            message = HumanMessage(
                content=[
                    {"type": "text", "text": prompt},
                    {
                        "type": "image_url",
                        "image_url": {
                            "url": (
                                f"data:{state['image_mime']};base64,"
                                f"{state['image_b64']}"
                            )
                        },
                    },
                ]
            )
        else:
            message = HumanMessage(
                content=f"{prompt}\n\nMenu text:\n{state.get('text', '')}"
            )

        extraction = self._call(
            self.llm.with_structured_output(Extraction), [message]
        )
        if not extraction.rows:
            return {"error": "no dishes found"}
        return {"rows": [row.model_dump() for row in extraction.rows]}

    def match(self, state: IngestState) -> dict[str, Any]:
        """Resolve exact and alias matches and collect contains candidates."""
        names = dict(state.get("names", {}))
        resolved = dict(state.get("resolved", {}))
        candidates = dict(state.get("candidates", {}))
        visited: set[str] = set()

        for row in state.get("rows", []):
            name = row["food"]
            key = key_of(name)
            if key in visited:
                continue
            visited.add(key)
            names[key] = name

            food = self.db.find_exact(state["org_id"], name)
            if food is None:
                food = self.db.find_alias(state["org_id"], name)
            if food is not None:
                resolved[key] = food
                candidates.pop(key, None)
            else:
                candidates[key] = self.db.find_contains(
                    state["org_id"], name, limit=8
                )
                resolved.pop(key, None)

        return {
            "names": names,
            "resolved": resolved,
            "candidates": candidates,
        }

    def resolve(self, state: IngestState) -> dict[str, Any]:
        """Ask the model to select exact dish matches from candidate lists."""
        resolved = dict(state.get("resolved", {}))
        names = state.get("names", {})

        for key, candidates in state.get("candidates", {}).items():
            if not candidates:
                continue
            choices = "\n".join(
                f"{index}: {candidate['name']}"
                for index, candidate in enumerate(candidates)
            )
            prompt = (
                "Select a candidate only if it is the SAME dish as the menu "
                "text, not merely similar. For example, 'Rice' is not 'Rice "
                "Kheer'. Return a zero-based candidate index, or null if no "
                "candidate is the same dish.\n\n"
                f"Menu text: {names.get(key, key)}\n"
                f"Candidates:\n{choices}"
            )
            choice = self._call(
                self.fast_llm.with_structured_output(Choice),
                [HumanMessage(content=prompt)],
            )
            if choice.index is not None and 0 <= choice.index < len(candidates):
                resolved[key] = candidates[choice.index]

        return {"resolved": resolved, "candidates": {}}

    def estimate(self, state: IngestState) -> dict[str, Any]:
        """Estimate macros for unmatched dishes in one structured call."""
        resolved = state.get("resolved", {})
        estimates = state.get("estimates", {})
        issues = state.get("issues", {})
        names = state.get("names", {})
        foods = [
            (key, name)
            for key, name in names.items()
            if key not in resolved and (key not in estimates or key in issues)
        ]
        if not foods:
            return {}

        food_prompts = []
        for key, name in foods:
            entry = f"- {name}"
            if key in issues:
                entry += f"\n  Previous validation issue: {issues[key]}"
            food_prompts.append(entry)
        prompt = (
            "Estimate typical single-serving macros for each Indian mess "
            "dish. Return one estimate per dish, preserving each food name "
            "exactly. Include calories, protein, carbs, fats, serving_label, "
            "diet_type (veg, egg, or non_veg), and confidence from 0 to 1.\n\n"
            "Dishes:\n"
            + "\n".join(food_prompts)
        )
        result = self._call(
            self.fast_llm.with_structured_output(Estimates),
            [HumanMessage(content=prompt)],
        )
        merged_estimates = dict(estimates)
        for estimate in result.estimates:
            key = key_of(estimate.food)
            if key in names:
                merged_estimates[key] = estimate.model_dump()
        return {
            "estimates": merged_estimates,
            "attempts": state.get("attempts", 0) + 1,
        }

    def validate(self, state: IngestState) -> dict[str, Any]:
        """Validate all estimates and return only failing issues."""
        issues = {
            key: message
            for key, estimate in state.get("estimates", {}).items()
            if (message := check_estimate(estimate)) is not None
        }
        return {"issues": issues}

    def route_after_validate(self, state: IngestState) -> Literal["estimate", "review"]:
        """Choose another estimation pass or move to review."""
        if state.get("issues") and state.get("attempts", 0) < 2:
            return "estimate"
        return "review"

    def review(self, state: IngestState) -> dict[str, Any]:
        """Pause for human approval without performing database side effects."""
        resolved = state.get("resolved", {})
        estimates = state.get("estimates", {})
        issues = state.get("issues", {})
        proposal: list[ProposalItem] = []

        for row in state.get("rows", []):
            key = key_of(row["food"])
            if key in resolved:
                food = resolved[key]
                item: ProposalItem = {
                    "day": row["day"],
                    "meal_type": row["meal_type"],
                    "food": row["food"],
                    "calories": food["calories"],
                    "protein": food["protein"],
                    "carbs": food["carbs"],
                    "fats": food["fats"],
                    "serving_label": food["serving_label"],
                    "diet_type": food["diet_type"],
                    "source": food["source"],
                    "food_id": food["id"],
                    "confidence": 1.0,
                    "issue": issues.get(key),
                }
            elif key in estimates:
                estimate = estimates[key]
                item = {
                    "day": row["day"],
                    "meal_type": row["meal_type"],
                    "food": row["food"],
                    "calories": estimate["calories"],
                    "protein": estimate["protein"],
                    "carbs": estimate["carbs"],
                    "fats": estimate["fats"],
                    "serving_label": estimate["serving_label"],
                    "diet_type": estimate["diet_type"],
                    "source": "estimated",
                    "food_id": None,
                    "confidence": estimate["confidence"],
                    "issue": issues.get(key),
                }
            else:
                raise ValueError(f"No match or estimate available for {row['food']!r}")
            proposal.append(item)

        resume = interrupt({"proposal": proposal})
        return {"approved": resume["items"]}

    def save(self, state: IngestState) -> dict[str, Any]:
        """Write approved items through the menu hierarchy and audit counts."""
        meal_types = state.get("meal_types", [])
        meal_type_ids = {
            meal_type["name"].casefold(): meal_type["id"]
            for meal_type in meal_types
        }
        approved: list[ProposalItem] = state.get("approved", [])
        estimated_food_ids: dict[str, str] = {}
        day_ids: dict[str, str] = {}
        slot_ids: dict[tuple[str, str], str] = {}
        menu_id: str | None = None
        week_start = date.fromisoformat(state["week_start"])
        saved = 0
        skipped = 0
        skipped_items: list[dict[str, str]] = []

        for item in approved:
            source = item["source"]
            food_key = key_of(item["food"])
            meal_type_name = item["meal_type"]
            meal_type_id = meal_type_ids.get(meal_type_name.casefold())
            if meal_type_id is None:
                skipped += 1
                skipped_items.append(
                    {
                        "food": item["food"],
                        "reason": (
                            f"meal type '{meal_type_name}' not found for this organization"
                        ),
                    }
                )
                continue

            day_name = item["day"].strip().lower()
            day_offset = _DAY_OFFSETS.get(day_name)
            if day_offset is None:
                skipped += 1
                skipped_items.append(
                    {"food": item["food"], "reason": "invalid day"}
                )
                continue

            if source == "estimated" and food_key not in estimated_food_ids:
                estimated_food_ids[food_key] = self.db.insert_org_food(
                    state["org_id"],
                    state["user_id"],
                    {
                        "name": item["food"],
                        "calories": item["calories"],
                        "protein": item["protein"],
                        "carbs": item["carbs"],
                        "fats": item["fats"],
                        "serving_label": item["serving_label"],
                        "diet_type": item["diet_type"],
                    },
                )

            item_date = week_start + timedelta(days=day_offset)
            if menu_id is None:
                menu_id = self.db.get_or_create_menu(
                    state["org_id"], state["user_id"], state["week_start"]
                )

            if day_name not in day_ids:
                day_ids[day_name] = self.db.get_or_create_day(
                    menu_id, day_name, item_date.isoformat()
                )
            day_id = day_ids[day_name]
            slot_key = (day_id, meal_type_id)
            if slot_key not in slot_ids:
                slot_ids[slot_key] = self.db.get_or_create_slot(
                    day_id, meal_type_id
                )
            slot_id = slot_ids[slot_key]

            global_food_id: str | None = None
            org_food_id: str | None = None
            if source == "global":
                global_food_id = item["food_id"]
                match_status = "matched_global"
            elif source == "local":
                org_food_id = item["food_id"]
                match_status = "matched_local"
            else:
                org_food_id = estimated_food_ids[food_key]
                match_status = "ai_estimated"

            menu_item: dict[str, Any] = {
                "food_name_raw": item["food"],
                "global_food_id": global_food_id,
                "org_food_id": org_food_id,
                "calories": item["calories"],
                "protein": item["protein"],
                "carbs": item["carbs"],
                "fats": item["fats"],
                "match_status": match_status,
                "diet_type": item["diet_type"],
            }
            self.db.insert_menu_item(slot_id, menu_item)
            saved += 1

        counts = {"saved": saved, "skipped": skipped}
        self.db.log_audit(
            state["org_id"],
            state["user_id"],
            "menu_ingested",
            "menus",
            counts,
        )
        return {**counts, "skipped_items": skipped_items}
