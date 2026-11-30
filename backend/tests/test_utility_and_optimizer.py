"""Tests for utility scoring, OR-Tools CP-SAT optimization, locked meals, replacement, and weekly repetition."""
import pytest
from app.models import PlannedMeal, Recipe, UserProfile
from app.services.optimizer import (
    InfeasiblePlanError,
    evaluate_budget_utility,
    evaluate_nutrition_utility,
    evaluate_schedule_utility,
    evaluate_variety_utility,
    optimize_daily_plan,
    optimize_weekly_plan,
)


def test_utility_components_and_weighted_sum(test_db_session):
    db, _, _ = test_db_session
    user = db.query(UserProfile).first()

    exact_totals = {
        "calories": user.nutrition_target.calories,
        "protein_g": user.nutrition_target.protein_g,
        "carbs_g": user.nutrition_target.carbs_g,
        "fat_g": user.nutrition_target.fat_g,
        "fibre_g": user.nutrition_target.fibre_g,
    }
    n_exact = evaluate_nutrition_utility(exact_totals, user, num_days=1)
    assert n_exact == 1.0

    deficient_totals = {
        "calories": user.nutrition_target.calories * 0.55,
        "protein_g": user.nutrition_target.protein_g * 0.40,
        "carbs_g": user.nutrition_target.carbs_g * 0.60,
        "fat_g": user.nutrition_target.fat_g * 0.60,
        "fibre_g": 10.0,
    }
    n_def = evaluate_nutrition_utility(deficient_totals, user, num_days=1)
    assert n_def < 0.5

    b_within = evaluate_budget_utility(240.0, 300.0, "balanced", False)
    b_over = evaluate_budget_utility(360.0, 300.0, "balanced", False)
    assert b_within > 0.8
    assert b_over == 0.0

    recipes = db.query(Recipe).limit(5).all()
    v_diverse = evaluate_variety_utility(recipes, num_days=1)
    v_repeated = evaluate_variety_utility([recipes[0]] * 5, num_days=1)
    assert v_diverse > v_repeated


def test_daily_optimization_and_explanation(test_db_session):
    db, _, _ = test_db_session
    user = db.query(UserProfile).first()
    res = optimize_daily_plan(db, user)

    chosen = res["chosen"]
    ev = res["evaluation"]
    exp = res["explanation"]

    enabled_slots = [s for s in user.meal_slots if s.is_enabled]
    assert len(chosen) == len(enabled_slots)
    assert ev["totals"]["cost_inr"] <= user.daily_budget_inr + 0.01
    assert 0.0 <= ev["utility_score"] <= 1.0

    # Verify exact weighted sum matches U = wN*N + wB*B + wT*T + wV*V + wP*P
    uw = user.utility_weights
    manual_u = (
        uw.w_nutrition * ev["nutrition_score"]
        + uw.w_budget * ev["budget_score"]
        + uw.w_taste * ev["taste_score"]
        + uw.w_variety * ev["variety_score"]
        + uw.w_practicality * ev["practicality_score"]
    )
    assert abs(ev["utility_score"] - manual_u) < 0.002
    assert "Why" in exp["headline"] or "schedule" in exp["headline"].lower()
    assert exp["candidates_evaluated"] > 0


def test_locked_meals_and_intelligent_replacement(test_db_session):
    db, _, _ = test_db_session
    user = db.query(UserProfile).first()
    initial = optimize_daily_plan(db, user)
    breakfast_item = next(i for i in initial["chosen"] if i["slot"].slot_key == "breakfast")

    # Lock breakfast and regenerate day
    locked_pm = PlannedMeal(
        plan_id=1,
        day_index=0,
        day_name="Today",
        slot_id=breakfast_item["slot"].id,
        slot_key="breakfast",
        slot_name=breakfast_item["slot"].display_name,
        recipe_id=breakfast_item["recipe"].id,
        servings=breakfast_item["servings"],
        is_locked=True,
        calories=breakfast_item["calories"],
        protein_g=breakfast_item["protein_g"],
        carbs_g=breakfast_item["carbs_g"],
        fat_g=breakfast_item["fat_g"],
        fibre_g=breakfast_item["fibre_g"],
        cost_inr=breakfast_item["cost_inr"],
        prep_time_mins=breakfast_item["prep_time_mins"],
    )
    locked_pm.recipe = breakfast_item["recipe"]

    regen = optimize_daily_plan(db, user, locked_meals=[locked_pm], seed_offset=5)
    regen_bf = next(i for i in regen["chosen"] if i["slot"].slot_key == "breakfast")
    assert regen_bf["recipe"].id == breakfast_item["recipe"].id
    assert regen_bf["servings"] == breakfast_item["servings"]

    # Intelligent replacement: lock everything except breakfast, exclude current breakfast recipe
    other_locked = []
    for item in initial["chosen"]:
        if item["slot"].slot_key != "breakfast":
            pm = PlannedMeal(
                plan_id=1,
                day_index=0,
                day_name="Today",
                slot_id=item["slot"].id,
                slot_key=item["slot"].slot_key,
                slot_name=item["slot"].display_name,
                recipe_id=item["recipe"].id,
                servings=item["servings"],
                is_locked=True,
                calories=item["calories"],
                protein_g=item["protein_g"],
                carbs_g=item["carbs_g"],
                fat_g=item["fat_g"],
                fibre_g=item["fibre_g"],
                cost_inr=item["cost_inr"],
                prep_time_mins=item["prep_time_mins"],
            )
            pm.recipe = item["recipe"]
            other_locked.append(pm)

    replaced = optimize_daily_plan(
        db,
        user,
        locked_meals=other_locked,
        exclude_slot_recipe=("breakfast", breakfast_item["recipe"].id),
    )
    new_bf = next(i for i in replaced["chosen"] if i["slot"].slot_key == "breakfast")
    assert new_bf["recipe"].id != breakfast_item["recipe"].id
    assert replaced["evaluation"]["totals"]["cost_inr"] <= user.daily_budget_inr + 0.01


def test_weekly_optimization_variety_and_budget(test_db_session):
    db, _, _ = test_db_session
    user = db.query(UserProfile).first()
    weekly = optimize_weekly_plan(db, user)

    chosen = weekly["chosen"]
    enabled_slots = [s for s in user.meal_slots if s.is_enabled]
    assert len(chosen) == 7 * len(enabled_slots)
    assert weekly["evaluation"]["totals"]["cost_inr"] <= user.weekly_budget_inr + 1.0

    # Check meal variety across the 7 days
    unique_ids = {i["recipe"].id for i in chosen}
    assert len(unique_ids) >= 12


def test_infeasible_budget_raises_clear_explanation(test_db_session):
    db, _, _ = test_db_session
    user = db.query(UserProfile).first()
    user.daily_budget_inr = 25.0  # Impossibly low for 5 meal slots
    user.dietary_restriction.relaxed_budget = False
    db.commit()

    with pytest.raises(InfeasiblePlanError) as exc_info:
        optimize_daily_plan(db, user)

    assert len(exc_info.value.conflicts) >= 1
    assert len(exc_info.value.suggestions) >= 1
