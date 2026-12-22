"""Supabase-backed database operations for food and menu agents."""

from typing import Final, Literal, Protocol, TypedDict

from supabase import Client


FoodSource = Literal["global", "local"]
DietType = Literal["veg", "egg", "non_veg"]
MatchStatus = Literal[
    "matched_global",
    "matched_local",
    "manual",
    "unmatched",
    "ai_estimated",
]

_FOOD_COLUMNS: Final[str] = (
    "id, name, calories, protein, carbs, fats, serving_label, diet_type"
)
_DIET_TYPES: Final[frozenset[str]] = frozenset({"veg", "egg", "non_veg"})
_MATCH_STATUSES: Final[frozenset[str]] = frozenset(
    {
        "matched_global",
        "matched_local",
        "manual",
        "unmatched",
        "ai_estimated",
    }
)
_DAYS_OF_WEEK: Final[frozenset[str]] = frozenset(
    {
        "monday",
        "tuesday",
        "wednesday",
        "thursday",
        "friday",
        "saturday",
        "sunday",
    }
)


class _FoodRow(TypedDict):
    id: str
    name: str
    calories: int
    protein: float
    carbs: float
    fats: float
    serving_label: str | None
    diet_type: DietType | None


class FoodRecord(TypedDict):
    id: str
    source: FoodSource
    name: str
    calories: int
    protein: float
    carbs: float
    fats: float
    serving_label: str | None
    diet_type: DietType | None


class MealType(TypedDict):
    id: str
    name: str


class FoodInput(TypedDict):
    name: str
    calories: int
    protein: float
    carbs: float
    fats: float


class OrgFoodInput(FoodInput, total=False):
    serving_label: str | None
    diet_type: DietType | None


class _MenuItemFields(TypedDict):
    food_name_raw: str
    calories: int
    protein: float
    carbs: float
    fats: float
    match_status: MatchStatus


class MenuItemInput(_MenuItemFields, total=False):
    global_food_id: str | None
    org_food_id: str | None
    diet_type: DietType | None


class FoodDBProtocol(Protocol):
    def find_exact(self, org_id: str, name: str) -> FoodRecord | None: ...

    def find_alias(self, org_id: str, name: str) -> FoodRecord | None: ...

    def find_contains(
        self, org_id: str, name: str, limit: int = 8
    ) -> list[FoodRecord]: ...

    def insert_org_food(
        self, org_id: str, user_id: str, food: OrgFoodInput
    ) -> str: ...

    def get_meal_types(self, org_id: str) -> list[MealType]: ...

    def get_or_create_menu(
        self, org_id: str, user_id: str, week_start: str
    ) -> str: ...

    def get_or_create_day(
        self, menu_id: str, day_of_week: str, date: str
    ) -> str: ...

    def get_or_create_slot(
        self, menu_day_id: str, meal_type_config_id: str
    ) -> str: ...

    def insert_menu_item(self, slot_id: str, item: MenuItemInput) -> str: ...

    def log_audit(
        self,
        org_id: str,
        user_id: str,
        action: str,
        target_table: str,
        metadata: dict[str, object],
    ) -> None: ...

    def log_agent_run(
        self,
        org_id: str,
        user_id: str,
        agent: str,
        status: str,
        duration_ms: int,
        metadata: dict[str, object],
    ) -> None: ...


class FoodDB:
    """Data access layer using a Supabase service-role client."""

    def __init__(self, client: Client) -> None:
        self.client = client

    @staticmethod
    def _escape_ilike(value: str) -> str:
        return value.replace("\\", "\\\\").replace("%", r"\%").replace("_", r"\_")

    @staticmethod
    def _to_food_record(row: _FoodRow, source: FoodSource) -> FoodRecord:
        return {
            "id": row["id"],
            "source": source,
            "name": row["name"],
            "calories": row["calories"],
            "protein": row["protein"],
            "carbs": row["carbs"],
            "fats": row["fats"],
            "serving_label": row["serving_label"],
            "diet_type": row["diet_type"],
        }

    def _get_food(
        self, table: str, food_id: str, org_id: str, source: FoodSource
    ) -> FoodRecord | None:
        query = self.client.table(table).select(_FOOD_COLUMNS).eq("id", food_id)
        if source == "local":
            query = query.eq("organization_id", org_id)

        response = query.limit(1).execute()
        if not response.data:
            return None
        return self._to_food_record(response.data[0], source)

    def find_exact(self, org_id: str, name: str) -> FoodRecord | None:
        response = (
            self.client.table("org_foods")
            .select(_FOOD_COLUMNS)
            .eq("organization_id", org_id)
            .ilike("name", self._escape_ilike(name))
            .limit(1)
            .execute()
        )
        if response.data:
            return self._to_food_record(response.data[0], "local")

        response = (
            self.client.table("foods")
            .select(_FOOD_COLUMNS)
            .ilike("name", self._escape_ilike(name))
            .limit(1)
            .execute()
        )
        if not response.data:
            return None
        return self._to_food_record(response.data[0], "global")

    def find_alias(self, org_id: str, name: str) -> FoodRecord | None:
        for scope in ("organization", "global"):
            query = (
                self.client.table("food_aliases")
                .select("global_food_id, org_food_id")
                .ilike("alias", self._escape_ilike(name))
                .limit(1)
            )
            if scope == "organization":
                query = query.eq("organization_id", org_id)
            else:
                query = query.is_("organization_id", "null")
            response = query.execute()
            if not response.data:
                continue
            alias = response.data[0]

            if alias["global_food_id"] is not None:
                return self._get_food(
                    "foods", alias["global_food_id"], org_id, "global"
                )
            if alias["org_food_id"] is not None:
                return self._get_food(
                    "org_foods", alias["org_food_id"], org_id, "local"
                )
        return None

    def find_contains(
        self, org_id: str, name: str, limit: int = 8
    ) -> list[FoodRecord]:
        if limit <= 0 or not name.strip():
            return []

        terms = list(
            dict.fromkeys(
                [name, *(word for word in name.split() if len(word) >= 3)]
            )
        )
        results: list[FoodRecord] = []
        seen: set[tuple[FoodSource, str]] = set()

        for table, source in (("foods", "global"), ("org_foods", "local")):
            for term in terms:
                query = (
                    self.client.table(table)
                    .select(_FOOD_COLUMNS)
                    .ilike("name", f"%{self._escape_ilike(term)}%")
                    .limit(limit)
                )
                if source == "local":
                    query = query.eq("organization_id", org_id)

                response = query.execute()
                for row in response.data or []:
                    key = (source, row["id"])
                    if key not in seen:
                        seen.add(key)
                        results.append(self._to_food_record(row, source))
                        if len(results) == limit:
                            return results
        return results

    def insert_org_food(
        self, org_id: str, user_id: str, food: OrgFoodInput
    ) -> str:
        diet_type = food.get("diet_type")
        if diet_type is not None and diet_type not in _DIET_TYPES:
            raise ValueError(f"Invalid diet_type: {diet_type}")

        response = (
            self.client.table("org_foods")
            .insert(
                {
                    "organization_id": org_id,
                    "created_by": user_id,
                    "name": food["name"],
                    "calories": food["calories"],
                    "protein": food["protein"],
                    "carbs": food["carbs"],
                    "fats": food["fats"],
                    "serving_label": food.get("serving_label"),
                    "diet_type": diet_type,
                }
            )
            .select("id")
            .limit(1)
            .execute()
        )
        return response.data[0]["id"]

    def get_meal_types(self, org_id: str) -> list[MealType]:
        response = (
            self.client.table("meal_type_configs")
            .select("id, name")
            .eq("organization_id", org_id)
            .order("display_order")
            .execute()
        )
        return [
            {"id": row["id"], "name": row["name"]}
            for row in response.data or []
        ]

    def get_or_create_menu(
        self, org_id: str, user_id: str, week_start: str
    ) -> str:
        response = (
            self.client.table("menus")
            .select("id")
            .eq("organization_id", org_id)
            .eq("week_start_date", week_start)
            .limit(1)
            .execute()
        )
        if response.data:
            return response.data[0]["id"]

        response = (
            self.client.table("menus")
            .insert(
                {
                    "organization_id": org_id,
                    "created_by": user_id,
                    "week_start_date": week_start,
                    "name": f"Week of {week_start}",
                }
            )
            .select("id")
            .limit(1)
            .execute()
        )
        return response.data[0]["id"]

    def get_or_create_day(
        self, menu_id: str, day_of_week: str, date: str
    ) -> str:
        normalized_day = day_of_week.lower()
        if normalized_day not in _DAYS_OF_WEEK:
            raise ValueError(f"Invalid day_of_week: {day_of_week}")

        response = (
            self.client.table("menu_days")
            .select("id")
            .eq("menu_id", menu_id)
            .eq("date", date)
            .limit(1)
            .execute()
        )
        if response.data:
            return response.data[0]["id"]

        response = (
            self.client.table("menu_days")
            .insert(
                {
                    "menu_id": menu_id,
                    "day_of_week": normalized_day,
                    "date": date,
                }
            )
            .select("id")
            .limit(1)
            .execute()
        )
        return response.data[0]["id"]

    def get_or_create_slot(
        self, menu_day_id: str, meal_type_config_id: str
    ) -> str:
        response = (
            self.client.table("menu_slots")
            .select("id")
            .eq("menu_day_id", menu_day_id)
            .eq("meal_type_config_id", meal_type_config_id)
            .limit(1)
            .execute()
        )
        if response.data:
            return response.data[0]["id"]

        response = (
            self.client.table("menu_slots")
            .insert(
                {
                    "menu_day_id": menu_day_id,
                    "meal_type_config_id": meal_type_config_id,
                    "display_order": 0,
                }
            )
            .select("id")
            .limit(1)
            .execute()
        )
        return response.data[0]["id"]

    def insert_menu_item(self, slot_id: str, item: MenuItemInput) -> str:
        match_status = item["match_status"]
        if match_status not in _MATCH_STATUSES:
            raise ValueError(f"Invalid match_status: {match_status}")
        diet_type = item.get("diet_type")
        if diet_type is not None and diet_type not in _DIET_TYPES:
            raise ValueError(f"Invalid diet_type: {diet_type}")

        response = (
            self.client.table("menu_items")
            .select("display_order")
            .eq("menu_slot_id", slot_id)
            .order("display_order", desc=True)
            .limit(1)
            .execute()
        )
        display_order = (
            0 if not response.data else response.data[0]["display_order"] + 1
        )

        response = (
            self.client.table("menu_items")
            .insert(
                {
                    "menu_slot_id": slot_id,
                    "food_name_raw": item["food_name_raw"],
                    "global_food_id": item.get("global_food_id"),
                    "org_food_id": item.get("org_food_id"),
                    "calories": item["calories"],
                    "protein": item["protein"],
                    "carbs": item["carbs"],
                    "fats": item["fats"],
                    "match_status": match_status,
                    "display_order": display_order,
                    "diet_type": diet_type,
                }
            )
            .select("id")
            .limit(1)
            .execute()
        )
        return response.data[0]["id"]

    def log_audit(
        self,
        org_id: str,
        user_id: str,
        action: str,
        target_table: str,
        metadata: dict[str, object],
    ) -> None:
        (
            self.client.table("audit_logs")
            .insert(
                {
                    "organization_id": org_id,
                    "actor_user_id": user_id,
                    "action": action,
                    "target_table": target_table,
                    "metadata": metadata,
                }
            )
            .execute()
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
        (
            self.client.table("agent_runs")
            .insert(
                {
                    "organization_id": org_id,
                    "user_id": user_id,
                    "agent": agent,
                    "status": status,
                    "duration_ms": duration_ms,
                    "metadata": metadata,
                }
            )
            .execute()
        )