"""LangChain tools for menu lookup, nutrition tracking, and meal logging."""

from datetime import date as Date
from typing import Any
from uuid import UUID

from langchain_core.tools import BaseTool, tool
from supabase import Client


_PROFILE_FIELDS = (
    "id, gender, height_cm, weight_kg, goal, target_calories, "
    "target_protein_g, target_carbs_g, target_fat_g, age"
)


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
    if gender == "male":
        gender_adjustment = 5
    elif gender == "female":
        gender_adjustment = -161
    elif gender == "other":
        gender_adjustment = -78
    else:
        raise ValueError(f"Unsupported profile gender: {gender}")

    bmr = 10 * weight_kg + 6.25 * height_cm - 5 * age + gender_adjustment
    goal = profile.get("goal") or "maintain"
    goal_adjustment = {"bulk": 300, "maintain": 0, "cut": -300}.get(goal)
    if goal_adjustment is None:
        raise ValueError(f"Unsupported profile goal: {goal}")

    calories = int(round(bmr * 1.55 + goal_adjustment))
    return {
        "target_calories": calories,
        "target_protein_g": round(weight_kg * 1.8, 1),
        "target_carbs_g": round(calories * 0.45 / 4, 1),
        "target_fat_g": round(calories * 0.25 / 9, 1),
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


def make_tools(client: Client, user_id: str, org_id: str) -> list[BaseTool]:
    """Create coach tools whose user and organization IDs are bound privately."""

    @tool
    def get_today_menu(date: str) -> dict[str, list[dict[str, Any]]]:
        """Get this organization's menu for an ISO date, grouped by meal type."""
        log_date = _validate_iso_date(date)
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
    def get_remaining_macros(date: str) -> dict[str, dict[str, int | float]]:
        """Return macro targets, amounts eaten, and amounts remaining for an ISO date."""
        log_date = _validate_iso_date(date)
        profile_response = (
            client.table("user_profiles")
            .select(_PROFILE_FIELDS)
            .eq("id", user_id)
            .limit(1)
            .execute()
        )
        profiles = _rows(profile_response)
        if not profiles:
            raise ValueError(f"No profile found for user {user_id}")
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

        eaten: dict[str, int | float] = {
            "calories": 0,
            "protein": 0,
            "carbs": 0,
            "fat": 0,
        }
        for row in menu_logs:
            eaten["calories"] += row["calories"] or 0
            eaten["protein"] += row["protein_g"] or 0
            eaten["carbs"] += row["carbs_g"] or 0
            eaten["fat"] += row["fat_g"] or 0
        for row in custom_logs:
            eaten["calories"] += row["calories"] or 0
            eaten["protein"] += row["protein_g"] or 0

        return {
            "targets": targets,
            "eaten": eaten,
            "remaining": {
                macro: targets[macro] - eaten[macro] for macro in targets
            },
        }

    @tool
    def log_item(menu_item_id: str) -> str:
        """Log a menu item by its UUID from today's menu using its macro snapshot."""
        try:
            menu_item_id = str(UUID(menu_item_id))
        except ValueError:
            return (
                "Could not log the item: menu_item_id must be the exact UUID "
                "from today's menu, not the item's name. Use the menu item's id."
            )

        log_date = Date.today().isoformat()
        item_response = (
            client.table("menu_items")
            .select("id, menu_slot_id, food_name_raw, calories, protein, carbs, fats")
            .eq("id", menu_item_id)
            .limit(1)
            .execute()
        )
        items = _rows(item_response)
        if not items:
            return (
                "Could not find that menu item. Use an exact id returned by "
                "get_today_menu; do not invent or alter item IDs."
            )
        item = items[0]

        slot_response = (
            client.table("menu_slots")
            .select("menu_day_id, meal_type_config_id")
            .eq("id", item["menu_slot_id"])
            .limit(1)
            .execute()
        )
        slots = _rows(slot_response)
        if not slots:
            return "Could not find the menu slot for that item. Refresh today's menu."
        slot = slots[0]

        day_response = (
            client.table("menu_days")
            .select("menu_id")
            .eq("id", slot["menu_day_id"])
            .limit(1)
            .execute()
        )
        days = _rows(day_response)
        if not days:
            return "Could not find the menu day for that item. Refresh today's menu."
        menu_response = (
            client.table("menus")
            .select("organization_id")
            .eq("id", days[0]["menu_id"])
            .limit(1)
            .execute()
        )
        menus = _rows(menu_response)
        if not menus or menus[0]["organization_id"] != org_id:
            return "That menu item is not available in this organization."

        meal_type_response = (
            client.table("meal_type_configs")
            .select("name")
            .eq("id", slot["meal_type_config_id"])
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )
        meal_types = _rows(meal_type_response)
        if not meal_types:
            return "Could not find the meal type for that item."
        meal_type_name = meal_types[0]["name"]

        duplicate_response = (
            client.table("meal_logs")
            .select("id")
            .eq("user_id", user_id)
            .eq("organization_id", org_id)
            .eq("menu_item_id", menu_item_id)
            .eq("log_date", log_date)
            .limit(1)
            .execute()
        )
        if _rows(duplicate_response):
            return f"{item['food_name_raw']} is already logged for today."

        client.table("meal_logs").insert(
            {
                "user_id": user_id,
                "menu_item_id": menu_item_id,
                "organization_id": org_id,
                "log_date": log_date,
                "meal_type_name": meal_type_name,
                "calories": item["calories"],
                "protein_g": item["protein"],
                "carbs_g": item["carbs"],
                "fat_g": item["fats"],
            }
        ).execute()
        return f"Logged {item['food_name_raw']} for today."

    return [get_today_menu, get_remaining_macros, log_item]
