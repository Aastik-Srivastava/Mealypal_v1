"""Deterministic ingestion graph nodes."""

from datetime import date, timedelta
from typing import Any, Literal

from db import FoodDBProtocol
from .schemas import IngestState, ProposalItem
from .validate import check_estimate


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
    """Deterministic data operations used by the ingestion graph."""

    def __init__(self, llm: object, db: FoodDBProtocol) -> None:
        self.llm = llm
        self.db = db

    def load_meal_types(self, state: IngestState) -> dict[str, Any]:
        """Load configured meal types for the organization."""
        return {"meal_types": self.db.get_meal_types(state["org_id"])}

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

    def save(self, state: IngestState) -> dict[str, int]:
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

        for item in approved:
            source = item["source"]
            food_key = key_of(item["food"])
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

            meal_type_id = meal_type_ids.get(item["meal_type"].casefold())
            if meal_type_id is None:
                skipped += 1
                continue

            day_name = item["day"].lower()
            day_offset = _DAY_OFFSETS[day_name]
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
        return counts
