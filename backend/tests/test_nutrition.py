"""Tests for nutritional calculations, recipe scaling, daily/weekly totals, and Mifflin-St Jeor guardrails."""
from app.models import Ingredient, Recipe
from app.services.nutrition import (
    aggregate_meals_dataframe,
    calculate_ingredient_contribution,
    estimate_nutrition_targets,
    recalculate_recipe_nutrition,
    scale_recipe_nutrition,
)


def test_ingredient_wise_and_recipe_calculation(test_db_session):
    db, _, _ = test_db_session
    poha_recipe = db.query(Recipe).filter(Recipe.name == "Kanda Poha with Peanuts").first()
    assert poha_recipe is not None
    assert poha_recipe.nutrition is not None

    # Manually sum ingredient contributions and verify exact match
    expected_cals = 0.0
    expected_pro = 0.0
    expected_cost = 0.0
    for ri in poha_recipe.ingredients:
        contrib = calculate_ingredient_contribution(ri.ingredient, ri.quantity_grams)
        expected_cals += contrib["calories"]
        expected_pro += contrib["protein_g"]
        expected_cost += contrib["cost_inr"]

    recalculated = recalculate_recipe_nutrition(db, poha_recipe)
    assert abs(recalculated.calories_per_serving - (expected_cals / poha_recipe.servings)) < 0.3
    assert abs(recalculated.protein_per_serving - (expected_pro / poha_recipe.servings)) < 0.3
    assert abs(recalculated.estimated_cost_per_serving_inr - (expected_cost / poha_recipe.servings)) < 0.1


def test_serving_size_adjustment_and_totals(test_db_session):
    db, _, _ = test_db_session
    dal_recipe = db.query(Recipe).filter(Recipe.name == "Dal Tadka with 2 Whole Wheat Rotis & Salad").first()
    assert dal_recipe is not None

    base = scale_recipe_nutrition(dal_recipe, 1.0)
    one_half = scale_recipe_nutrition(dal_recipe, 1.5)
    assert abs(one_half["calories"] - base["calories"] * 1.5) < 0.3
    assert abs(one_half["protein_g"] - base["protein_g"] * 1.5) < 0.3
    assert abs(one_half["cost_inr"] - base["cost_inr"] * 1.5) < 0.1

    daily_totals = aggregate_meals_dataframe([base, one_half])
    assert abs(daily_totals["total_calories"] - (base["calories"] + one_half["calories"])) < 0.2
    weekly_totals = aggregate_meals_dataframe([base] * 7)
    assert abs(weekly_totals["total_calories"] - base["calories"] * 7) < 0.5


def test_mifflin_st_jeor_and_safety_guardrails():
    res = estimate_nutrition_targets(
        age=28,
        sex="male",
        height_cm=175.0,
        weight_kg=72.0,
        activity_level="moderate",
        dietary_objective="maintain",
    )
    # BMR = 10*72 + 6.25*175 - 5*28 + 5 = 720 + 1093.75 - 140 + 5 = 1678.75
    assert abs(res["bmr"] - 1678.8) < 0.5
    assert res["calories"] >= 1500
    assert res["protein_g"] > 50

    # Safety floor for aggressive weight loss on petite female
    low_res = estimate_nutrition_targets(
        age=25,
        sex="female",
        height_cm=150.0,
        weight_kg=45.0,
        activity_level="sedentary",
        dietary_objective="weight_loss",
    )
    assert low_res["calories"] >= 1200.0
    assert len(low_res["warnings"]) >= 1

    # Minor caution warning
    minor_res = estimate_nutrition_targets(
        age=15,
        sex="female",
        height_cm=160.0,
        weight_kg=52.0,
        activity_level="moderate",
        dietary_objective="general_healthy",
    )
    assert any("under 18" in w.lower() for w in minor_res["warnings"])


def test_seeded_dataset_exceeds_60_recipes(test_db_session):
    db, _, _ = test_db_session
    count = db.query(Recipe).count()
    ing_count = db.query(Ingredient).count()
    assert count >= 60
    assert ing_count >= 75
