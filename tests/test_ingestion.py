from collections import Counter, defaultdict, deque
import sqlite3
from typing import Any

from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.types import Command
from pydantic import BaseModel

from ingestion.graph import build_graph
from ingestion.nodes import IngestionNodes, key_of
from ingestion.schemas import (
    Choice,
    Estimates,
    Extraction,
    MacroEstimate,
)


def food_record(
    food_id: str,
    name: str,
    source: str = "global",
) -> dict[str, Any]:
    return {
        "id": food_id,
        "source": source,
        "name": name,
        "calories": 200,
        "protein": 8.0,
        "carbs": 32.0,
        "fats": 5.0,
        "serving_label": "1 serving",
        "diet_type": "veg",
    }


class FakeDB:
    """In-memory implementation of the FoodDB operations used by ingestion."""

    def __init__(
        self,
        *,
        global_foods: list[dict[str, Any]] | None = None,
        local_foods: list[dict[str, Any]] | None = None,
        aliases: dict[str, dict[str, Any]] | None = None,
        contains: dict[str, list[dict[str, Any]]] | None = None,
        meal_types: list[dict[str, str]] | None = None,
    ) -> None:
        self.global_foods = {
            key_of(food["name"]): food for food in global_foods or []
        }
        self.local_foods = {
            key_of(food["name"]): food for food in local_foods or []
        }
        self.aliases = aliases or {}
        self.contains = contains or {}
        self.meal_types = meal_types or [
            {"id": "meal-lunch", "name": "Lunch"},
            {"id": "meal-dinner", "name": "Dinner"},
        ]
        self.org_foods: list[dict[str, Any]] = []
        self.menus: dict[tuple[str, str], str] = {}
        self.days: dict[tuple[str, str], dict[str, str]] = {}
        self.slots: dict[tuple[str, str], str] = {}
        self.menu_items: list[dict[str, Any]] = []
        self.audit_logs: list[dict[str, Any]] = []
        self.agent_runs: list[dict[str, Any]] = []

    def find_exact(self, org_id: str, name: str) -> dict[str, Any] | None:
        key = key_of(name)
        return self.local_foods.get(key) or self.global_foods.get(key)

    def find_alias(self, org_id: str, name: str) -> dict[str, Any] | None:
        return self.aliases.get(key_of(name))

    def find_contains(
        self, org_id: str, name: str, limit: int = 8
    ) -> list[dict[str, Any]]:
        return self.contains.get(key_of(name), [])[:limit]

    def insert_org_food(
        self, org_id: str, user_id: str, food: dict[str, Any]
    ) -> str:
        food_id = f"org-food-{len(self.org_foods) + 1}"
        self.org_foods.append(
            {
                "id": food_id,
                "organization_id": org_id,
                "created_by": user_id,
                **food,
            }
        )
        return food_id

    def get_meal_types(self, org_id: str) -> list[dict[str, str]]:
        return list(self.meal_types)

    def get_or_create_menu(
        self, org_id: str, user_id: str, week_start: str
    ) -> str:
        key = (org_id, week_start)
        if key not in self.menus:
            self.menus[key] = f"menu-{len(self.menus) + 1}"
        return self.menus[key]

    def get_or_create_day(
        self, menu_id: str, day_of_week: str, date: str
    ) -> str:
        key = (menu_id, date)
        if key not in self.days:
            self.days[key] = {
                "id": f"day-{len(self.days) + 1}",
                "menu_id": menu_id,
                "day_of_week": day_of_week,
                "date": date,
            }
        return self.days[key]["id"]

    def get_or_create_slot(
        self, menu_day_id: str, meal_type_config_id: str
    ) -> str:
        key = (menu_day_id, meal_type_config_id)
        if key not in self.slots:
            self.slots[key] = f"slot-{len(self.slots) + 1}"
        return self.slots[key]

    def insert_menu_item(self, slot_id: str, item: dict[str, Any]) -> str:
        item_id = f"menu-item-{len(self.menu_items) + 1}"
        self.menu_items.append({"id": item_id, "menu_slot_id": slot_id, **item})
        return item_id

    def log_audit(
        self,
        org_id: str,
        user_id: str,
        action: str,
        target_table: str,
        metadata: dict[str, object],
    ) -> None:
        self.audit_logs.append(
            {
                "organization_id": org_id,
                "actor_user_id": user_id,
                "action": action,
                "target_table": target_table,
                "metadata": metadata,
            }
        )

    def log_agent_run(
        self,
        org_id: str,
        user_id: str,
        agent: str,
        status: str,
        duration_ms: int,
        metadata: dict[str, object],
    ) -> None:
        self.agent_runs.append(
            {
                "organization_id": org_id,
                "user_id": user_id,
                "agent": agent,
                "status": status,
                "duration_ms": duration_ms,
                "metadata": metadata,
            }
        )


class FakeStructuredLLM:
    def __init__(self, owner: "FakeLLM", schema: type[BaseModel]) -> None:
        self.owner = owner
        self.schema = schema

    def invoke(self, messages: Any) -> BaseModel:
        self.owner.calls[self.schema] += 1
        self.owner.messages[self.schema].append(messages)
        if not self.owner.responses[self.schema]:
            raise AssertionError(f"No scripted response for {self.schema.__name__}")
        return self.owner.responses[self.schema].popleft()


class FakeLLM:
    """Structured-output fake that consumes responses in call order per schema."""

    def __init__(self, responses: dict[type[BaseModel], list[BaseModel]] | None = None):
        self.responses = defaultdict(deque)
        for schema, scripted in (responses or {}).items():
            self.responses[schema].extend(scripted)
        self.calls: Counter[type[BaseModel]] = Counter()
        self.messages: dict[type[BaseModel], list[Any]] = defaultdict(list)

    def with_structured_output(
        self, schema: type[BaseModel]
    ) -> FakeStructuredLLM:
        return FakeStructuredLLM(self, schema)


def build_test_graph(llm: FakeLLM, db: FakeDB) -> Any:
    checkpointer = SqliteSaver(sqlite3.connect(":memory:", check_same_thread=False))
    checkpointer.setup()
    return build_graph(llm, db, checkpointer)


def extracted(*foods: str, day: str = "Monday", meal_type: str = "Lunch") -> Extraction:
    return Extraction(
        rows=[
            {"day": day, "meal_type": meal_type, "food": name}
            for name in foods
        ]
    )


def estimate(
    food: str,
    *,
    calories: int,
    protein: float,
    carbs: float,
    fats: float,
) -> Estimates:
    return Estimates(
        estimates=[
            MacroEstimate(
                food=food,
                calories=calories,
                protein=protein,
                carbs=carbs,
                fats=fats,
                serving_label="1 bowl",
                diet_type="veg",
                confidence=0.85,
            )
        ]
    )


def invoke_until_review(
    graph: Any, state: dict[str, Any], thread_id: str
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    result = graph.invoke(
        state,
        {"configurable": {"thread_id": thread_id}},
    )
    interrupts = result.get("__interrupt__", ())
    assert interrupts
    return result, interrupts[0].value["proposal"]


def test_exact_match_resolves_without_llm_resolution() -> None:
    db = FakeDB(global_foods=[food_record("rice-id", "Rice")])
    llm = FakeLLM()
    nodes = IngestionNodes(llm, db)
    state = {
        "org_id": "org-1",
        "rows": [{"day": "Monday", "meal_type": "Lunch", "food": "Rice"}],
    }

    matched = nodes.match(state)
    resolved = nodes.resolve({**state, **matched})

    assert resolved["resolved"]["rice"]["id"] == "rice-id"
    assert resolved["candidates"] == {}
    assert llm.calls[Choice] == 0


def test_alias_match_resolves_without_llm_resolution() -> None:
    aliased_food = food_record("dal-id", "Dal", source="local")
    db = FakeDB(aliases={"dal fry": aliased_food})
    llm = FakeLLM()
    nodes = IngestionNodes(llm, db)
    state = {
        "org_id": "org-1",
        "rows": [{"day": "Monday", "meal_type": "Lunch", "food": "Dal Fry"}],
    }

    matched = nodes.match(state)
    resolved = nodes.resolve({**state, **matched})

    assert resolved["resolved"]["dal fry"]["id"] == "dal-id"
    assert resolved["resolved"]["dal fry"]["source"] == "local"
    assert llm.calls[Choice] == 0


def test_ambiguous_contains_candidate_is_resolved_by_llm() -> None:
    poha = food_record("poha-id", "Poha")
    db = FakeDB(contains={"veg poha": [poha]})
    llm = FakeLLM({Choice: [Choice(index=0, reason="same dish")]})
    nodes = IngestionNodes(llm, db)
    state = {
        "org_id": "org-1",
        "rows": [{"day": "Monday", "meal_type": "Lunch", "food": "Veg Poha"}],
    }

    matched = nodes.match(state)
    resolved = nodes.resolve({**state, **matched})

    assert resolved["resolved"]["veg poha"]["id"] == "poha-id"
    assert llm.calls[Choice] == 1


def test_extract_uses_primary_model_and_resolve_estimate_use_fast_model() -> None:
    primary_llm = FakeLLM({Extraction: [extracted("Mystery curry")]})
    fast_llm = FakeLLM(
        {
            Choice: [Choice(index=0, reason="same dish")],
            Estimates: [
                estimate(
                    "Unmatched dish",
                    calories=300,
                    protein=20,
                    carbs=30,
                    fats=8,
                )
            ],
        }
    )
    nodes = IngestionNodes(primary_llm, FakeDB(), fast_llm=fast_llm)

    nodes.extract(
        {
            "meal_types": [{"id": "meal-lunch", "name": "Lunch"}],
            "text": "Mystery curry",
        }
    )
    nodes.resolve(
        {
            "names": {"known dish": "Known dish"},
            "candidates": {"known dish": [food_record("known-id", "Known dish")]},
        }
    )
    nodes.estimate(
        {
            "names": {"unmatched dish": "Unmatched dish"},
            "resolved": {},
        }
    )

    assert primary_llm.calls[Extraction] == 1
    assert primary_llm.calls[Choice] == 0
    assert primary_llm.calls[Estimates] == 0
    assert fast_llm.calls[Choice] == 1
    assert fast_llm.calls[Estimates] == 1


def test_invalid_estimate_is_retried_with_validation_issue() -> None:
    llm = FakeLLM(
        {
            Extraction: [extracted("Mystery curry")],
            Estimates: [
                estimate("Mystery curry", calories=100, protein=0, carbs=0, fats=0),
                estimate("Mystery curry", calories=300, protein=20, carbs=30, fats=8),
            ],
        }
    )
    graph = build_test_graph(llm, FakeDB())
    paused, proposal = invoke_until_review(
        graph,
        {
            "org_id": "org-1",
            "user_id": "user-1",
            "week_start": "2026-03-02",
            "text": "Mystery curry",
        },
        "estimate-retry",
    )

    assert llm.calls[Estimates] == 2
    retry_prompt = llm.messages[Estimates][1][0].content
    assert "macros imply" in retry_prompt
    assert proposal[0]["issue"] is None
    assert paused["attempts"] == 2


def test_full_run_saves_items_to_their_menu_slots() -> None:
    llm = FakeLLM(
        {
            Extraction: [
                Extraction(
                    rows=[
                        {"day": "Monday", "meal_type": "Lunch", "food": "Rice"},
                        {"day": "Monday", "meal_type": "Lunch", "food": "Dal"},
                        {"day": "Tuesday", "meal_type": "Dinner", "food": "Chana"},
                    ]
                )
            ],
            Estimates: [
                estimate("Chana", calories=400, protein=20, carbs=60, fats=10)
            ],
        }
    )
    db = FakeDB(
        global_foods=[food_record("rice-id", "Rice")],
        local_foods=[food_record("dal-id", "Dal", source="local")],
    )
    graph = build_test_graph(llm, db)
    config = {"configurable": {"thread_id": "t1"}}
    paused = graph.invoke(
        {
            "org_id": "org-1",
            "user_id": "user-1",
            "week_start": "2026-03-02",
            "text": "menu",
        },
        config,
    )
    proposal = paused["__interrupt__"][0].value["proposal"]
    result = graph.invoke(Command(resume={"items": proposal}), config)

    assert result["saved"] == 3
    assert result["skipped"] == 0
    assert len(db.org_foods) == 1
    assert db.days[("menu-1", "2026-03-02")]["day_of_week"] == "monday"
    assert db.days[("menu-1", "2026-03-03")]["day_of_week"] == "tuesday"

    lunch_slot = db.slots[("day-1", "meal-lunch")]
    dinner_slot = db.slots[("day-2", "meal-dinner")]
    by_food = {item["food_name_raw"]: item for item in db.menu_items}
    assert by_food["Rice"]["menu_slot_id"] == lunch_slot
    assert by_food["Rice"]["global_food_id"] == "rice-id"
    assert by_food["Rice"]["match_status"] == "matched_global"
    assert by_food["Dal"]["menu_slot_id"] == lunch_slot
    assert by_food["Dal"]["org_food_id"] == "dal-id"
    assert by_food["Dal"]["match_status"] == "matched_local"
    assert by_food["Chana"]["menu_slot_id"] == dinner_slot
    assert by_food["Chana"]["org_food_id"] == db.org_foods[0]["id"]
    assert by_food["Chana"]["match_status"] == "ai_estimated"


def test_unknown_meal_type_is_skipped() -> None:
    db = FakeDB(meal_types=[{"id": "meal-lunch", "name": "Lunch"}])
    nodes = IngestionNodes(FakeLLM(), db)
    result = nodes.save(
        {
            "org_id": "org-1",
            "user_id": "user-1",
            "week_start": "2026-03-02",
            "meal_types": db.get_meal_types("org-1"),
            "approved": [
                {
                    "day": "Monday",
                    "meal_type": "Brunch",
                    "food": "Rice",
                    "calories": 200,
                    "protein": 8.0,
                    "carbs": 32.0,
                    "fats": 5.0,
                    "serving_label": "1 serving",
                    "diet_type": "veg",
                    "source": "global",
                    "food_id": "rice-id",
                    "confidence": 1.0,
                    "issue": None,
                }
            ],
        }
    )

    assert result == {
        "saved": 0,
        "skipped": 1,
        "skipped_items": [
            {
                "food": "Rice",
                "reason": "meal type 'Brunch' not found for this organization",
            }
        ],
    }
    assert db.menu_items == []
    assert db.audit_logs[0]["metadata"] == {"saved": 0, "skipped": 1}


def test_invalid_day_is_skipped_with_reason() -> None:
    db = FakeDB()
    nodes = IngestionNodes(FakeLLM(), db)
    result = nodes.save(
        {
            "org_id": "org-1",
            "user_id": "user-1",
            "week_start": "2026-03-02",
            "meal_types": db.get_meal_types("org-1"),
            "approved": [
                {
                    "day": "Funday",
                    "meal_type": "Lunch",
                    "food": "Rice",
                    "calories": 200,
                    "protein": 8.0,
                    "carbs": 32.0,
                    "fats": 5.0,
                    "serving_label": "1 serving",
                    "diet_type": "veg",
                    "source": "global",
                    "food_id": "rice-id",
                    "confidence": 1.0,
                    "issue": None,
                }
            ],
        }
    )

    assert result["skipped_items"] == [{"food": "Rice", "reason": "invalid day"}]
    assert result["skipped"] == 1
    assert db.menu_items == []


def test_pending_review_survives_sqlite_reopen(tmp_path) -> None:
    llm = FakeLLM({Extraction: [extracted("Rice")]})
    db = FakeDB(global_foods=[food_record("rice-id", "Rice")])
    checkpoint_path = tmp_path / "checkpoints.db"
    config = {"configurable": {"thread_id": "persisted-review"}}

    first_connection = sqlite3.connect(checkpoint_path, check_same_thread=False)
    first_checkpointer = SqliteSaver(first_connection)
    first_checkpointer.setup()
    first_graph = build_graph(llm, db, first_checkpointer)
    paused, proposal = invoke_until_review(
        first_graph,
        {
            "org_id": "org-1",
            "user_id": "user-1",
            "week_start": "2026-03-02",
            "text": "Rice",
        },
        "persisted-review",
    )
    assert paused["__interrupt__"]
    first_connection.close()

    second_connection = sqlite3.connect(checkpoint_path, check_same_thread=False)
    second_checkpointer = SqliteSaver(second_connection)
    second_checkpointer.setup()
    second_graph = build_graph(FakeLLM(), db, second_checkpointer)
    restored_state = second_graph.get_state(config)

    assert restored_state.values
    assert restored_state.next
    result = second_graph.invoke(Command(resume={"items": proposal}), config)

    assert result["saved"] == 1
    assert result["skipped"] == 0
    second_connection.close()
