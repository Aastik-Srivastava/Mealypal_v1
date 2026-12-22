from coach.tools import compute_targets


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
