import json
from copy import deepcopy
from types import SimpleNamespace
from typing import cast

from coach.tools import make_tools
from db import FoodDBProtocol
from supabase import Client


LOCAL_DATE = "2026-12-21"
MENU_ITEM_ID = "a6c9cf85-3b9c-4541-b8ae-2e11802ddc46"


class FakeClient:
    def __init__(self) -> None:
        self.rows: dict[str, list[dict]] = {
            "menu_items": [
                {
                    "id": MENU_ITEM_ID,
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
                    "meal_type_config_id": "meal-type-lunch",
                }
            ],
            "menu_days": [
                {
                    "id": "day-1",
                    "menu_id": "menu-1",
                    "date": LOCAL_DATE,
                }
            ],
            "menus": [{"id": "menu-1", "organization_id": "org-1"}],
            "meal_type_configs": [
                {
                    "id": "meal-type-lunch",
                    "organization_id": "org-1",
                    "name": "Lunch",
                },
                {
                    "id": "meal-type-snacks",
                    "organization_id": "org-1",
                    "name": "Snacks",
                },
            ],
            "meal_logs": [],
            "meal_log_custom_items": [],
            "user_profiles": [],
        }

    def table(self, name: str) -> "FakeQuery":
        return FakeQuery(self, name)


class FakeQuery:
    def __init__(self, client: FakeClient, table_name: str) -> None:
        self.client = client
        self.table_name = table_name
        self.fields = ""
        self.filters: list[tuple[str, object]] = []
        self.limit_count: int | None = None
        self.operation = "select"
        self.payload: dict | list[dict] | None = None

    def select(self, fields: str) -> "FakeQuery":
        self.fields = fields
        return self

    def eq(self, field: str, value: object) -> "FakeQuery":
        self.filters.append((field, value))
        return self

    def limit(self, count: int) -> "FakeQuery":
        self.limit_count = count
        return self

    def order(self, _field: str, **_kwargs: object) -> "FakeQuery":
        return self

    def insert(self, payload: dict | list[dict]) -> "FakeQuery":
        self.operation = "insert"
        self.payload = payload
        return self

    def delete(self) -> "FakeQuery":
        self.operation = "delete"
        return self

    def _value(self, row: dict, field: str) -> object:
        if field == "menus.organization_id":
            menu = next(
                (
                    candidate
                    for candidate in self.client.rows["menus"]
                    if candidate["id"] == row.get("menu_id")
                ),
                {},
            )
            return menu.get("organization_id")
        return row.get(field)

    def execute(self) -> SimpleNamespace:
        if self.operation == "insert":
            inserted = self.payload if isinstance(self.payload, list) else [self.payload]
            self.client.rows[self.table_name].extend(deepcopy(inserted))
            return SimpleNamespace(data=deepcopy(inserted))

        matches = [
            row
            for row in self.client.rows[self.table_name]
            if all(self._value(row, field) == value for field, value in self.filters)
        ]
        if self.operation == "delete":
            for row in matches:
                self.client.rows[self.table_name].remove(row)
            return SimpleNamespace(data=deepcopy(matches))

        if self.limit_count is not None:
            matches = matches[: self.limit_count]
        if self.table_name == "meal_logs" and "menu_items(" in self.fields:
            for row in matches:
                menu_item = next(
                    (
                        item
                        for item in self.client.rows["menu_items"]
                        if item["id"] == row.get("menu_item_id")
                    ),
                    {},
                )
                row["menu_items"] = {"food_name_raw": menu_item.get("food_name_raw")}
        return SimpleNamespace(data=deepcopy(matches))


class FakeFoodDB:
    def __init__(self) -> None:
        self.meal_types = [
            {"id": "meal-type-lunch", "name": "Lunch"},
            {"id": "meal-type-snacks", "name": "Snacks"},
        ]
        self.food = {
            "id": "food-1",
            "source": "global",
            "name": "Samosa",
            "calories": 250,
            "protein": 5,
            "carbs": 30,
            "fats": 12,
            "serving_label": "1 piece",
            "diet_type": "veg",
        }

    def find_exact(self, _org_id: str, _name: str):
        return self.food

    def find_alias(self, _org_id: str, _name: str):
        return None

    def find_contains(self, _org_id: str, _name: str, limit: int = 8):
        return [self.food][:limit]

    def get_meal_types(self, _org_id: str):
        return self.meal_types


def build_tools(client: FakeClient | None = None):
    fake_client = client or FakeClient()
    tools = make_tools(
        cast(Client, fake_client),
        cast(FoodDBProtocol, FakeFoodDB()),
        "user-1",
        "org-1",
        LOCAL_DATE,
    )
    return fake_client, {coach_tool.name: coach_tool for coach_tool in tools}


def test_log_menu_items_creates_one_row_per_serving_and_reports_totals() -> None:
    client, tools = build_tools()

    result = json.loads(
        tools["log_menu_items"].invoke(
            {"items": [{"menu_item_id": MENU_ITEM_ID, "servings": 2}]}
        )
    )

    logs = client.rows["meal_logs"]
    assert len(logs) == 2
    assert all(row["user_id"] == "user-1" for row in logs)
    assert all(row["organization_id"] == "org-1" for row in logs)
    assert all(row["log_date"] == LOCAL_DATE for row in logs)
    assert all(row["meal_type_name"] == "Lunch" for row in logs)
    assert all(row["calories"] == 200 and row["protein_g"] == 5 for row in logs)
    assert result["logged"] == [
        {"kind": "menu", "name": "2 x Rice", "calories": 400, "protein_g": 10}
    ]
    assert result["day_totals"]["calories"] == 400
    assert "Logged 2 x Rice: 400 kcal, 10g protein." in result["summary"]


def test_log_menu_items_rejects_another_organizations_menu() -> None:
    client = FakeClient()
    client.rows["menus"][0]["organization_id"] = "org-2"
    client, tools = build_tools(client)

    result = json.loads(
        tools["log_menu_items"].invoke(
            {"items": [{"menu_item_id": MENU_ITEM_ID, "servings": 1}]}
        )
    )

    assert "does not belong to this organization" in result["summary"]
    assert client.rows["meal_logs"] == []
    assert result["logged"] == []


def test_log_menu_items_rejects_an_item_from_another_date() -> None:
    client = FakeClient()
    client.rows["menu_days"][0]["date"] = "2026-12-20"
    client, tools = build_tools(client)

    result = json.loads(
        tools["log_menu_items"].invoke(
            {"items": [{"menu_item_id": MENU_ITEM_ID, "servings": 1}]}
        )
    )

    assert "not on the user's local date" in result["summary"]
    assert client.rows["meal_logs"] == []


def test_log_menu_items_rejects_servings_over_ten_per_item() -> None:
    client, tools = build_tools()

    result = json.loads(
        tools["log_menu_items"].invoke(
            {"items": [{"menu_item_id": MENU_ITEM_ID, "servings": 50}]}
        )
    )

    assert "between 0.5 and 10" in result["summary"]
    assert client.rows["meal_logs"] == []
    assert result["logged"] == []


def test_custom_item_totals_scale_with_servings() -> None:
    client, tools = build_tools()

    result = json.loads(
        tools["log_custom_item"].invoke(
            {
                "food_name": "Samosa",
                "servings": 2,
                "meal_type_name": "snacks",
                "calories_per_serving": 250,
                "protein_g_per_serving": 5,
                "source": "database",
            }
        )
    )

    row = client.rows["meal_log_custom_items"][0]
    assert {
        "user_id": row["user_id"],
        "organization_id": row["organization_id"],
        "log_date": row["log_date"],
        "meal_type_name": row["meal_type_name"],
        "food_name": row["food_name"],
        "calories": row["calories"],
        "protein_g": row["protein_g"],
    } == {
        "user_id": "user-1",
        "organization_id": "org-1",
        "log_date": LOCAL_DATE,
        "meal_type_name": "Snacks",
        "food_name": "Samosa",
        "calories": 500,
        "protein_g": 10,
    }
    assert result["logged"] == [
        {
            "kind": "custom",
            "name": "2 x Samosa",
            "calories": 500,
            "protein_g": 10,
        }
    ]
    assert result["day_totals"]["calories"] == 500


def test_custom_item_rejects_protein_that_exceeds_calorie_energy() -> None:
    client, tools = build_tools()

    result = tools["log_custom_item"].invoke(
        {
            "food_name": "Protein food",
            "servings": 1,
            "meal_type_name": "Lunch",
            "calories_per_serving": 50,
            "protein_g_per_serving": 20,
            "source": "database",
        }
    )

    assert "protein calories exceed" in result
    assert client.rows["meal_log_custom_items"] == []


def test_custom_item_unknown_meal_type_lists_valid_names() -> None:
    client, tools = build_tools()

    result = tools["log_custom_item"].invoke(
        {
            "food_name": "Samosa",
            "servings": 1,
            "meal_type_name": "Brunch",
            "calories_per_serving": 250,
            "protein_g_per_serving": 5,
            "source": "database",
        }
    )

    assert "Valid meal types: Lunch, Snacks" in result
    assert client.rows["meal_log_custom_items"] == []


def test_remove_log_does_not_delete_another_users_row() -> None:
    client = FakeClient()
    client.rows["meal_logs"].append(
        {
            "id": "foreign-log",
            "user_id": "user-2",
            "organization_id": "org-1",
        }
    )
    client, tools = build_tools(client)

    result = tools["remove_log"].invoke({"log_id": "foreign-log", "kind": "menu"})

    assert "not found for this user" in result
    assert len(client.rows["meal_logs"]) == 1
    assert client.rows["meal_logs"][0]["user_id"] == "user-2"


def test_tool_user_id_is_bound_and_cannot_be_overridden() -> None:
    client, tools = build_tools()
    menu_tool = tools["log_menu_items"]

    assert "user_id" not in menu_tool.args
    menu_tool.invoke(
        {
            "items": [
                {
                    "menu_item_id": MENU_ITEM_ID,
                    "servings": 1,
                    "user_id": "user-2",
                }
            ],
            "user_id": "user-2",
        }
    )

    assert client.rows["meal_logs"][0]["user_id"] == "user-1"
