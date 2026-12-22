"""Schemas and shared state definitions for menu ingestion."""

from typing import Any, Literal, TypedDict

from pydantic import BaseModel, Field

from db import DietType


Day = Literal[
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
]
IngestSource = Literal["global", "local", "estimated"]


class ExtractedRow(BaseModel):
    """One dish extracted from a menu."""

    day: Day
    meal_type: str
    food: str


class Extraction(BaseModel):
    """Structured rows extracted from menu input."""

    rows: list[ExtractedRow]


class Choice(BaseModel):
    """A selected candidate index and its explanation."""

    index: int | None
    reason: str


class MacroEstimate(BaseModel):
    """Estimated nutrition values for one dish."""

    food: str
    calories: int
    protein: float
    carbs: float
    fats: float
    serving_label: str
    diet_type: DietType
    confidence: float = Field(ge=0, le=1)


class Estimates(BaseModel):
    """Nutrition estimates produced for menu dishes."""

    estimates: list[MacroEstimate]


class ProposalItem(TypedDict):
    """A menu item awaiting review or approval."""

    day: Day
    meal_type: str
    food: str
    calories: int
    protein: float
    carbs: float
    fats: float
    serving_label: str | None
    diet_type: DietType | None
    source: IngestSource
    food_id: str | None
    confidence: float | None
    issue: str | None


class IngestState(TypedDict, total=False):
    """State carried between ingestion graph nodes."""

    org_id: str
    user_id: str
    week_start: str
    text: str
    image_b64: str
    image_mime: str
    meal_types: list[dict[str, Any]]
    rows: list[dict[str, Any]]
    names: dict[str, str]
    resolved: dict[str, dict[str, Any]]
    candidates: dict[str, list[dict[str, Any]]]
    estimates: dict[str, dict[str, Any]]
    issues: dict[str, str]
    attempts: int
    approved: list[ProposalItem]
    saved: int
    skipped: int
    skipped_items: list[dict[str, str]]
    error: str | None
