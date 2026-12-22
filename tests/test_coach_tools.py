import json
from types import SimpleNamespace

from coach.tools import compute_targets, make_tools


def test_compute_targets_for_male_bulk_profile() -> None:
    profile = {
        "age": 30,
        "height_cm": 180,
        "weight_kg": 80,
        "gender": "male",
        "goal": "bulk",
    }

    assert compute_targets(profile) == {
        "target_calories": 2931,
        "target_protein_g": 144.0,
        "target_carbs_g": 405.6,
        "target_fat_g": 81.4,
    }


def test_compute_targets_for_female_cut_profile() -> None:
    profile = {
        "age": 25,
        "height_cm": 165,
        "weight_kg": 60,
        "gender": "female",
        "goal": "cut",
    }

    assert compute_targets(profile) == {
        "target_calories": 1551,
        "target_protein_g": 108.0,
        "target_carbs_g": 182.8,
        "target_fat_g": 43.1,
    }


def test_compute_targets_match_web_formula_for_maintain_profile() -> None:
    profile = {
        "age": 25,
        "height_cm": 175,
        "weight_kg": 70,
        "gender": "male",
        "goal": "maintain",
    }

    assert compute_targets(profile) == {
        "target_calories": 2427,
        "target_protein_g": 126.0,
        "target_carbs_g": 329.1,
        "target_fat_g": 67.4,
    }


class _MenuQuery:
    def __init__(self, client: "_MenuClient", table: str) -> None:
        self.client = client
        self.table = table
        self.filters: dict[str, object] = {}
        self.inserted: dict | None = None

    def select(self, _columns: str) -> "_MenuQuery":
        return self

    def eq(self, field: str, value: object) -> "_MenuQuery":
        self.filters[field] = value
        return self

    def limit(self, _count: int) -> "_MenuQuery":
        return self

    def insert(self, row: dict) -> "_MenuQuery":
        self.inserted = row
        return self

    def execute(self) -> SimpleNamespace:
        if self.inserted is not None:
            self.client.rows[self.table].append(self.inserted)
            return SimpleNamespace(data=[self.inserted])
        rows = [
            row
            for row in self.client.rows[self.table]
            if all(row.get(field) == value for field, value in self.filters.items())
        ]
        return SimpleNamespace(data=rows)


class _MenuClient:
    def __init__(self) -> None:
        self.rows = {
            "menu_items": [
                {
                    "id": "a6c9cf85-3b9c-4541-b8ae-2e11802ddc46",
                    "menu_slot_id": "slot-1",
                    "food_name_raw": "Rice",
                    "calories": 200,
                    "protein": 5,
                    "carbs": 40,
                    "fats": 2,
                }
            ],
            "menu_slots": [
                {
                    "id": "slot-1",
                    "menu_day_id": "day-1",
                    "meal_type_config_id": "meal-1",
                }
            ],
            "menu_days": [
                {"id": "day-1", "menu_id": "menu-1", "date": "2026-12-22"}
            ],
            "menus": [{"id": "menu-1", "organization_id": "org-other"}],
            "meal_type_configs": [{"id": "meal-1", "organization_id": "org-1"}],
            "meal_logs": [],
            "meal_log_custom_items": [],
        }

    def table(self, name: str) -> _MenuQuery:
        return _MenuQuery(self, name)


def test_coach_cannot_log_menu_item_from_another_organization() -> None:
    client = _MenuClient()
    tools = make_tools(client, object(), "user-1", "org-1", "2026-12-22")
    log_menu_items = next(tool for tool in tools if tool.name == "log_menu_items")

    result = json.loads(
        log_menu_items.invoke(
            {
                "items": [
                    {
                        "menu_item_id": "a6c9cf85-3b9c-4541-b8ae-2e11802ddc46",
                        "servings": 1,
                    }
                ]
            }
        )
    )

    assert "does not belong to this organization" in result["summary"]
    assert result["logged"] == []
    assert client.rows["meal_logs"] == []
