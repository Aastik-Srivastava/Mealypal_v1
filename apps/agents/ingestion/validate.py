"""Validation helpers for estimated nutrition values."""

from typing import Any


def check_estimate(e: dict[str, Any]) -> str | None:
    """Return a validation issue for an implausible macro estimate."""
    for field in ("calories", "protein", "carbs", "fats"):
        if e[field] < 0:
            return f"{field} cannot be negative"

    if e["calories"] > 1500:
        return "calories cannot exceed 1500"
    if e["protein"] > 100:
        return "protein cannot exceed 100 g"
    if e["carbs"] > 250:
        return "carbs cannot exceed 250 g"
    if e["fats"] > 120:
        return "fats cannot exceed 120 g"

    calories = e["calories"]
    if calories >= 30:
        implied_calories = 4 * e["protein"] + 4 * e["carbs"] + 9 * e["fats"]
        ratio = implied_calories / calories
        if not 0.75 <= ratio <= 1.25:
            return (
                f"macros imply ~{implied_calories:.0f} kcal "
                f"but calories={calories}"
            )
    return None
