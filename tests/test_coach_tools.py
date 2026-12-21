from apps.agents.coach.tools import compute_targets
from apps.agents.coach.tools import make_tools


def test_compute_targets_for_male_bulk_profile() -> None:
    profile = {
        "age": 30,
        "height_cm": 180,
        "weight_kg": 80,
        "gender": "male",
        "goal": "bulk",
    }

    assert compute_targets(profile) == {
        "target_calories": 3059,
        "target_protein_g": 144.0,
        "target_carbs_g": 344.1,
        "target_fat_g": 85.0,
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
        "target_calories": 1785,
        "target_protein_g": 108.0,
        "target_carbs_g": 200.8,
        "target_fat_g": 49.6,
    }


def test_log_item_rejects_food_name_instead_of_uuid() -> None:
    class NoQueryClient:
        def table(self, _name: str) -> None:
            raise AssertionError("Invalid menu item IDs must not query the database")

    log_item = make_tools(NoQueryClient(), "user-1", "org-1")[2]

    result = log_item.invoke({"menu_item_id": "chicken_curry"})

    assert "exact UUID" in result


def test_log_item_returns_feedback_for_unknown_uuid() -> None:
    class EmptyClient:
        def table(self, _name: str) -> "EmptyQuery":
            return EmptyQuery()

    class EmptyQuery:
        def select(self, _fields: str) -> "EmptyQuery":
            return self

        def eq(self, _field: str, _value: str) -> "EmptyQuery":
            return self

        def limit(self, _count: int) -> "EmptyQuery":
            return self

        def execute(self):
            return type("Response", (), {"data": []})()

    log_item = make_tools(EmptyClient(), "user-1", "org-1")[2]

    result = log_item.invoke(
        {"menu_item_id": "a6c9cf85-3b9c-4541-b8ae-2e11802ddc46"}
    )

    assert "Could not find that menu item" in result
