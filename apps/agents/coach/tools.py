"""LangChain tools for menu lookup, nutrition tracking, and meal logging."""

import json
import math
from datetime import date as Date
from datetime import datetime, timezone
from typing import Any, Literal
from uuid import UUID

from langchain_core.tools import BaseTool, tool
from pydantic import BaseModel, Field
from supabase import Client

from db import FoodDBProtocol


_PROFILE_FIELDS = (
    "id, gender, height_cm, weight_kg, goal, target_calories, "
    "target_protein_g, target_carbs_g, target_fat_g, age"
)


class MenuLogItemInput(BaseModel):
    menu_item_id: str = Field(description="Exact menu item ID from today's menu.")
    servings: float = Field(
        default=1,
        description="Number of servings to log, from 0.5 through 10.",
    )


class LogMenuItemsInput(BaseModel):
    items: list[MenuLogItemInput]


def _round_like_web(value: float) -> int:
    return math.floor(value + 0.5)


def _round_tenth_like_web(value: float) -> float:
    return _round_like_web(value * 10) / 10


def _format_servings(value: float) -> str:
    return f"{value:g}"


def _format_item_name(servings: float, name: str) -> str:
    if servings == 1:
        return name
    return f"{_format_servings(servings)} x {name}"


def compute_targets(profile: dict[str, Any]) -> dict[str, int | float]:
    """Calculate daily targets; ``other`` uses the midpoint sex coefficient."""
    required = ("age", "height_cm", "weight_kg", "gender")
    missing = [field for field in required if profile.get(field) is None]
    if missing:
        raise ValueError(
            "Cannot calculate nutrition targets; missing profile fields: "
            + ", ".join(missing)
        )

    age = float(profile["age"])
    height_cm = float(profile["height_cm"])
    weight_kg = float(profile["weight_kg"])
    gender = profile["gender"]
    bmr_base = 10 * weight_kg + 6.25 * height_cm - 5 * age
    male_bmr = bmr_base + 5
    female_bmr = bmr_base - 161
    if gender == "male":
        bmr = male_bmr
    elif gender == "female":
        bmr = female_bmr
    elif gender == "other":
        bmr = (male_bmr + female_bmr) / 2
    else:
        raise ValueError(f"Unsupported profile gender: {gender}")

    goal = profile.get("goal") or "maintain"
    goal_adjustment = {"bulk": 350, "maintain": 0, "cut": -400}.get(goal)
    if goal_adjustment is None:
        raise ValueError(f"Unsupported profile goal: {goal}")

    calories = _round_like_web(bmr * 1.45) + goal_adjustment
    protein = _round_tenth_like_web(1.8 * weight_kg)
    fat = _round_tenth_like_web(calories * 0.25 / 9)
    carbs = _round_tenth_like_web((calories - protein * 4 - fat * 9) / 4)
    return {
        "target_calories": calories,
        "target_protein_g": protein,
        "target_carbs_g": carbs,
        "target_fat_g": fat,
    }


def _validate_iso_date(value: str) -> str:
    try:
        parsed = Date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError("date must be in YYYY-MM-DD ISO format") from exc
    if parsed.isoformat() != value:
        raise ValueError("date must be in YYYY-MM-DD ISO format")
    return value


def _rows(response: Any) -> list[dict[str, Any]]:
    return response.data or []


def _logged_at() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _tool_result(
    summaries: list[str],
    logged: list[dict[str, str | int | float]],
    totals: dict[str, int | float],
) -> str:
    return json.dumps(
        {
            "summary": "\n".join(summaries),
            "logged": logged,
            "day_totals": totals,
        },
        ensure_ascii=False,
    )


def make_tools(
    client: Client,
    db: FoodDBProtocol,
    user_id: str,
    org_id: str,
    local_date: str,
) -> list[BaseTool]:
    """Create tools with user, organization, and local date bound in the closure."""
    log_date = _validate_iso_date(local_date)

    def get_day_totals() -> dict[str, int | float]:
        totals: dict[str, int | float] = {
            "calories": 0,
            "protein_g": 0,
            "carbs_g": 0,
            "fat_g": 0,
        }
        menu_logs = _rows(
            client.table("meal_logs")
            .select("calories, protein_g, carbs_g, fat_g")
            .eq("user_id", user_id)
            .eq("organization_id", org_id)
            .eq("log_date", log_date)
            .execute()
        )
        custom_logs = _rows(
            client.table("meal_log_custom_items")
            .select("calories, protein_g")
            .eq("user_id", user_id)
            .eq("organization_id", org_id)
            .eq("log_date", log_date)
            .execute()
        )
        for row in menu_logs:
            totals["calories"] += row.get("calories") or 0
            totals["protein_g"] += row.get("protein_g") or 0
            totals["carbs_g"] += row.get("carbs_g") or 0
            totals["fat_g"] += row.get("fat_g") or 0
        for row in custom_logs:
            totals["calories"] += row.get("calories") or 0
            totals["protein_g"] += row.get("protein_g") or 0
        return totals

    def get_menu_item(
        menu_item_id: str,
    ) -> tuple[dict[str, Any] | None, str | None]:
        try:
            exact_id = str(UUID(menu_item_id))
        except ValueError:
            return None, "menu_item_id must be the exact UUID from today's menu."

        items = _rows(
            client.table("menu_items")
            .select(
                "id, menu_slot_id, food_name_raw, calories, protein, carbs, fats"
            )
            .eq("id", exact_id)
            .limit(1)
            .execute()
        )
        if not items:
            return None, "menu item was not found."
        item = items[0]

        slots = _rows(
            client.table("menu_slots")
            .select("menu_day_id, meal_type_config_id")
            .eq("id", item["menu_slot_id"])
            .limit(1)
            .execute()
        )
        if not slots:
            return None, "menu item has no menu slot."
        slot = slots[0]

        days = _rows(
            client.table("menu_days")
            .select("menu_id, date")
            .eq("id", slot["menu_day_id"])
            .limit(1)
            .execute()
        )
        if not days:
            return None, "menu item has no menu day."
        day = days[0]
        if day.get("date") != log_date:
            return None, "menu item is not on the user's local date."

        menus = _rows(
            client.table("menus")
            .select("organization_id")
            .eq("id", day["menu_id"])
            .limit(1)
            .execute()
        )
        if not menus or menus[0].get("organization_id") != org_id:
            return None, "menu item does not belong to this organization."

        meal_types = _rows(
            client.table("meal_type_configs")
            .select("name")
            .eq("id", slot["meal_type_config_id"])
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )
        item["meal_type_name"] = meal_types[0]["name"] if meal_types else "Meal"
        return item, None

    @tool
    def get_today_menu() -> dict[str, list[dict[str, Any]]]:
        """Get today's menu grouped by meal type, including item IDs and macros."""
        day_response = (
            client.table("menu_days")
            .select("id, menus!inner(organization_id)")
            .eq("date", log_date)
            .eq("menus.organization_id", org_id)
            .execute()
        )

        grouped: dict[str, list[dict[str, Any]]] = {}
        for day in _rows(day_response):
            slot_response = (
                client.table("menu_slots")
                .select(
                    "id, meal_type_configs!inner(name), "
                    "menu_items(id, food_name_raw, calories, protein, "
                    "carbs, fats, diet_type)"
                )
                .eq("menu_day_id", day["id"])
                .execute()
            )
            for slot in _rows(slot_response):
                meal_type = slot["meal_type_configs"]["name"]
                items = grouped.setdefault(meal_type, [])
                for item in slot.get("menu_items") or []:
                    items.append(
                        {
                            "id": item["id"],
                            "name": item["food_name_raw"],
                            "calories": item["calories"],
                            "protein": item["protein"],
                            "carbs": item["carbs"],
                            "fats": item["fats"],
                            "diet_type": item["diet_type"],
                        }
                    )
        return grouped

    @tool
    def get_remaining_macros() -> dict[str, dict[str, int | float]]:
        """Return nutrition targets, amounts eaten, and amounts remaining today."""
        profile_response = (
            client.table("user_profiles")
            .select(_PROFILE_FIELDS)
            .eq("id", user_id)
            .limit(1)
            .execute()
        )
        profiles = _rows(profile_response)
        if not profiles:
            raise ValueError("No nutrition profile found for the current user.")
        profile = profiles[0]

        computed: dict[str, int | float] | None = None
        stored_fields = (
            "target_calories",
            "target_protein_g",
            "target_carbs_g",
            "target_fat_g",
        )
        if any(profile.get(field) is None for field in stored_fields):
            computed = compute_targets(profile)

        target_fields = {
            "calories": "target_calories",
            "protein": "target_protein_g",
            "carbs": "target_carbs_g",
            "fat": "target_fat_g",
        }
        targets: dict[str, int | float] = {}
        for macro, field in target_fields.items():
            if profile.get(field) is not None:
                targets[macro] = profile[field]
            elif computed is not None:
                targets[macro] = computed[field]
            else:
                raise RuntimeError(f"No target value available for {field}")

        totals = get_day_totals()
        eaten = {
            "calories": totals["calories"],
            "protein": totals["protein_g"],
            "carbs": totals["carbs_g"],
            "fat": totals["fat_g"],
        }
        return {
            "targets": targets,
            "eaten": eaten,
            "remaining": {
                macro: targets[macro] - eaten[macro] for macro in targets
            },
        }

    @tool
    def get_today_logs() -> list[dict[str, Any]]:
        """List every menu and custom food logged for the user's local date."""
        menu_logs = _rows(
            client.table("meal_logs")
            .select(
                "id, calories, protein_g, meal_type_name, "
                "menu_items(food_name_raw)"
            )
            .eq("user_id", user_id)
            .eq("organization_id", org_id)
            .eq("log_date", log_date)
            .execute()
        )
        custom_logs = _rows(
            client.table("meal_log_custom_items")
            .select("id, food_name, calories, protein_g, meal_type_name")
            .eq("user_id", user_id)
            .eq("organization_id", org_id)
            .eq("log_date", log_date)
            .execute()
        )
        result: list[dict[str, Any]] = []
        for row in menu_logs:
            item = row.get("menu_items") or {}
            if isinstance(item, list):
                item = item[0] if item else {}
            result.append(
                {
                    "log_id": row["id"],
                    "kind": "menu",
                    "name": item.get("food_name_raw", ""),
                    "servings": 1,
                    "calories": row.get("calories") or 0,
                    "protein_g": row.get("protein_g") or 0,
                    "meal_type": row.get("meal_type_name") or "Meal",
                }
            )
        for row in custom_logs:
            result.append(
                {
                    "log_id": row["id"],
                    "kind": "custom",
                    "name": row["food_name"],
                    "servings": 1,
                    "calories": row.get("calories") or 0,
                    "protein_g": row.get("protein_g") or 0,
                    "meal_type": row["meal_type_name"],
                }
            )
        return result

    @tool(args_schema=LogMenuItemsInput)
    def log_menu_items(items: list[MenuLogItemInput]) -> str:
        """Batch-log menu items; each item has menu_item_id and optional servings (0.5–10)."""
        summaries: list[str] = []
        logged: list[dict[str, str | int | float]] = []

        for request in items:
            requested = request.model_dump()
            menu_item_id = str(requested.get("menu_item_id", ""))
            raw_servings = requested.get("servings", 1)
            try:
                servings = float(raw_servings)
            except (TypeError, ValueError):
                summaries.append(f"Could not log {menu_item_id}: servings must be a number.")
                continue
            if not math.isfinite(servings) or not 0.5 <= servings <= 10:
                summaries.append(
                    f"Could not log {menu_item_id}: servings must be between 0.5 and 10."
                )
                continue

            item, error = get_menu_item(menu_item_id)
            if error:
                summaries.append(f"Could not log {menu_item_id}: {error}")
                continue
            if item is None:
                summaries.append(f"Could not log {menu_item_id}: menu item was not found.")
                continue

            whole_servings = math.floor(servings)
            fractional_serving = servings - whole_servings
            portions = [1.0] * whole_servings
            if fractional_serving > 1e-9:
                portions.append(fractional_serving)
            calories_logged = 0
            protein_logged = 0.0
            for portion in portions:
                is_whole_serving = portion == 1.0
                row = {
                    "user_id": user_id,
                    "menu_item_id": item["id"],
                    "organization_id": org_id,
                    "log_date": log_date,
                    "meal_type_name": item["meal_type_name"],
                    "calories": (
                        item["calories"]
                        if is_whole_serving
                        else _round_like_web(item["calories"] * portion)
                    ),
                    "protein_g": (
                        item["protein"]
                        if is_whole_serving
                        else _round_tenth_like_web(item["protein"] * portion)
                    ),
                    "carbs_g": (
                        item["carbs"]
                        if is_whole_serving
                        else _round_tenth_like_web(item["carbs"] * portion)
                    ),
                    "fat_g": (
                        item["fats"]
                        if is_whole_serving
                        else _round_tenth_like_web(item["fats"] * portion)
                    ),
                    "logged_at": _logged_at(),
                }
                client.table("meal_logs").insert(row).execute()
                calories_logged += row["calories"] or 0
                protein_logged += row["protein_g"] or 0

            label = _format_item_name(servings, item["food_name_raw"])
            one_serving = " (1 serving)" if servings == 1 else ""
            summaries.append(
                f"Logged {label}{one_serving}: {calories_logged} kcal, "
                f"{protein_logged:g}g protein."
            )
            logged.append(
                {
                    "kind": "menu",
                    "name": label,
                    "calories": calories_logged,
                    "protein_g": protein_logged,
                }
            )

        totals = get_day_totals()
        summaries.append(
            "Day totals: "
            f"{totals['calories']} kcal, {totals['protein_g']}g protein, "
            f"{totals['carbs_g']}g carbs, {totals['fat_g']}g fat."
        )
        return _tool_result(summaries, logged, totals)

    @tool
    def lookup_food(name: str) -> str:
        """Find up to five exact, alias, or partial food database matches."""
        candidates: list[dict[str, Any]] = []
        seen: set[tuple[str, str]] = set()

        def add_candidate(food: dict[str, Any] | None) -> None:
            if food is None:
                return
            key = (str(food.get("source", "")), str(food.get("id", food["name"])))
            if key in seen:
                return
            seen.add(key)
            candidates.append(
                {
                    "name": food["name"],
                    "calories": food["calories"],
                    "protein": food["protein"],
                    "serving_label": food.get("serving_label"),
                }
            )

        add_candidate(db.find_exact(org_id, name))
        if len(candidates) < 5:
            add_candidate(db.find_alias(org_id, name))
        if len(candidates) < 5:
            for food in db.find_contains(org_id, name, limit=5):
                add_candidate(food)
                if len(candidates) == 5:
                    break
        return json.dumps(candidates, ensure_ascii=False) if candidates else "not found"

    @tool
    def log_custom_item(
        food_name: str,
        servings: float,
        meal_type_name: str,
        calories_per_serving: float,
        protein_g_per_serving: float,
        source: Literal["database", "estimate"],
    ) -> str:
        """Log an off-menu food with per-serving macros and its source."""
        food_name = food_name.strip()
        if not food_name:
            return "Could not log the custom item: food_name is required."
        if not math.isfinite(servings) or not 0.5 <= servings <= 10:
            return "Could not log the custom item: servings must be between 0.5 and 10."
        if not math.isfinite(calories_per_serving) or not 0 <= calories_per_serving <= 1500:
            return "Could not log the custom item: calories per serving must be between 0 and 1500."
        if not math.isfinite(protein_g_per_serving) or not 0 <= protein_g_per_serving <= 100:
            return "Could not log the custom item: protein per serving must be between 0 and 100g."
        if protein_g_per_serving * 4 > calories_per_serving * 1.1:
            return "Could not log the custom item: protein calories exceed the stated calories."

        valid_meal_types = db.get_meal_types(org_id)
        canonical_meal_type = next(
            (
                meal_type["name"]
                for meal_type in valid_meal_types
                if meal_type["name"].casefold() == meal_type_name.strip().casefold()
            ),
            None,
        )
        if canonical_meal_type is None:
            names = ", ".join(meal_type["name"] for meal_type in valid_meal_types)
            valid_names = names or "none configured"
            return (
                f"Could not log the custom item: unknown meal type "
                f"'{meal_type_name}'. Valid meal types: {valid_names}."
            )

        calories = _round_like_web(calories_per_serving * servings)
        protein_g = _round_tenth_like_web(protein_g_per_serving * servings)
        client.table("meal_log_custom_items").insert(
            {
                "user_id": user_id,
                "organization_id": org_id,
                "log_date": log_date,
                "meal_type_name": canonical_meal_type,
                "food_name": food_name,
                "calories": calories,
                "protein_g": protein_g,
                "logged_at": _logged_at(),
            }
        ).execute()

        estimated = source == "estimate"
        name = _format_item_name(servings, food_name)
        if estimated:
            name = f"{name} (estimated)"
        one_serving = " (1 serving)" if servings == 1 else ""
        summary = (
            f"Logged {name}{one_serving}: {calories} kcal, {protein_g:g}g protein "
            f"for {canonical_meal_type}."
        )
        totals = get_day_totals()
        totals_summary = (
            "Day totals: "
            f"{totals['calories']} kcal, {totals['protein_g']}g protein, "
            f"{totals['carbs_g']}g carbs, {totals['fat_g']}g fat."
        )
        logged = [
            {
                "kind": "custom",
                "name": name,
                "calories": calories,
                "protein_g": protein_g,
            }
        ]
        return _tool_result([summary, totals_summary], logged, totals)

    @tool
    def remove_log(log_id: str, kind: Literal["menu", "custom"]) -> str:
        """Undo one of the user's own menu or custom food log entries."""
        table_name = "meal_logs" if kind == "menu" else "meal_log_custom_items"
        rows = _rows(
            client.table(table_name)
            .select("id")
            .eq("id", log_id)
            .eq("user_id", user_id)
            .eq("organization_id", org_id)
            .execute()
        )
        if not rows:
            return "Could not remove that log: it was not found for this user."

        client.table(table_name).delete().eq("id", log_id).eq(
            "user_id", user_id
        ).eq("organization_id", org_id).execute()
        return "Removed the log entry."

    return [
        get_today_menu,
        get_remaining_macros,
        get_today_logs,
        log_menu_items,
        lookup_food,
        log_custom_item,
        remove_log,
    ]
