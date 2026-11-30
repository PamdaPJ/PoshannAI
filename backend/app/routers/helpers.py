"""Shared router helpers for user lookup, serialization, and live plan recalculation."""
from sqlalchemy.orm import Session, joinedload

from app.config import MEDICAL_SAFETY_DISCLAIMER
from app.models import (
    ConsumedMeal,
    MealHistory,
    MealPlan,
    MealRating,
    PlannedMeal,
    Recipe,
    RecipeIngredient,
    UserProfile,
)
from app.services.nutrition import (
    aggregate_meals_dataframe,
    get_profile_safety_warnings,
    scale_recipe_nutrition,
)
from app.services.optimizer import (
    build_plan_explanation,
    compute_practicality_score,
    evaluate_schedule_utility,
    get_usable_pantry_map,
)
from app.services.preferences import compute_learned_recipe_rating_score, get_user_taste_map


def get_active_user(db: Session) -> UserProfile:
    """Fetch the primary local user profile with all related preferences loaded."""
    user = (
        db.query(UserProfile)
        .options(
            joinedload(UserProfile.nutrition_target),
            joinedload(UserProfile.dietary_restriction),
            joinedload(UserProfile.allergies),
            joinedload(UserProfile.food_preference),
            joinedload(UserProfile.utility_weights),
            joinedload(UserProfile.meal_slots),
        )
        .order_by(UserProfile.id.asc())
        .first()
    )
    if user is None:
        from app.services.seed import seed_database
        seed_database(db)
        user = (
            db.query(UserProfile)
            .options(
                joinedload(UserProfile.nutrition_target),
                joinedload(UserProfile.dietary_restriction),
                joinedload(UserProfile.allergies),
                joinedload(UserProfile.food_preference),
                joinedload(UserProfile.utility_weights),
                joinedload(UserProfile.meal_slots),
            )
            .order_by(UserProfile.id.asc())
            .first()
        )
    return user


def serialize_user_profile(user: UserProfile) -> dict:
    warnings = get_profile_safety_warnings(user)
    return {
        "id": user.id,
        "name": user.name,
        "age": user.age,
        "sex": user.sex,
        "height_cm": user.height_cm,
        "weight_kg": user.weight_kg,
        "activity_level": user.activity_level,
        "dietary_objective": user.dietary_objective,
        "daily_budget_inr": user.daily_budget_inr,
        "weekly_budget_inr": user.weekly_budget_inr,
        "spending_preference": user.spending_preference,
        "max_prep_time_mins": user.max_prep_time_mins,
        "currency": user.currency,
        "theme": user.theme,
        "is_demo": user.is_demo,
        "onboarded": user.onboarded,
        "nutrition_target": user.nutrition_target,
        "dietary_restriction": user.dietary_restriction,
        "allergies": user.allergies,
        "food_preference": user.food_preference,
        "utility_weights": user.utility_weights,
        "meal_slots": sorted(user.meal_slots or [], key=lambda s: s.slot_order),
        "safety_warnings": warnings,
        "disclaimer": MEDICAL_SAFETY_DISCLAIMER,
    }


def serialize_recipe(db: Session, recipe: Recipe, user_id: int | None = None, taste_score: float | None = None) -> dict:
    ratings = [r for r in (recipe.ratings or []) if (user_id is None or r.user_id == user_id)]
    avg_rating = round(sum(r.rating for r in ratings) / len(ratings), 2) if ratings else None
    learned = compute_learned_recipe_rating_score(ratings) if ratings else None

    ing_out = []
    for ri in (recipe.ingredients or []):
        ing = ri.ingredient
        if not ing:
            continue
        factor = float(ri.quantity_grams) / 100.0
        price_100g = ing.price.price_per_100g_inr if ing.price else 10.0
        ing_out.append({
            "id": ri.id,
            "ingredient_id": ing.id,
            "ingredient_name": ing.name,
            "category": ing.category,
            "quantity_grams": ri.quantity_grams,
            "display_quantity": ri.display_quantity,
            "is_optional": ri.is_optional,
            "calories_contrib": round(ing.calories_per_100g * factor, 1),
            "protein_contrib": round(ing.protein_per_100g * factor, 1),
            "cost_contrib_inr": round(price_100g * factor, 2),
            "verification_status": ing.verification_status,
        })

    return {
        "id": recipe.id,
        "name": recipe.name,
        "description": recipe.description,
        "meal_category": recipe.meal_category,
        "eligible_slots_json": recipe.eligible_slots_json or [],
        "cuisine": recipe.cuisine,
        "servings": recipe.servings,
        "serving_label": recipe.serving_label,
        "cooking_yield_factor": recipe.cooking_yield_factor,
        "prep_time_mins": recipe.prep_time_mins,
        "cook_time_mins": recipe.cook_time_mins,
        "difficulty": recipe.difficulty,
        "spice_level": recipe.spice_level,
        "equipment_json": recipe.equipment_json or [],
        "allergens_json": recipe.allergens_json or [],
        "dietary_tags_json": recipe.dietary_tags_json or [],
        "is_jain_friendly": recipe.is_jain_friendly,
        "primary_ingredient": recipe.primary_ingredient,
        "food_group": recipe.food_group,
        "instructions_json": recipe.instructions_json or [],
        "image_key": recipe.image_key,
        "is_custom": recipe.is_custom,
        "is_favourite": recipe.is_favourite,
        "nutrition": recipe.nutrition,
        "ingredients": ing_out,
        "average_rating": avg_rating,
        "rating_count": len(ratings),
        "learned_taste_score": taste_score if taste_score is not None else learned,
    }


def serialize_plan(db: Session, plan: MealPlan, user_id: int) -> dict:
    consumed_planned_ids = {
        c.planned_meal_id
        for c in db.query(ConsumedMeal.planned_meal_id)
        .filter(ConsumedMeal.user_id == user_id, ConsumedMeal.planned_meal_id.isnot(None))
        .all()
    }
    meals_out = []
    for m in sorted(plan.meals or [], key=lambda x: (x.day_index, x.id)):
        rec_out = serialize_recipe(db, m.recipe, user_id=user_id) if m.recipe else None
        meals_out.append({
            "id": m.id,
            "plan_id": m.plan_id,
            "day_index": m.day_index,
            "day_name": m.day_name,
            "slot_id": m.slot_id,
            "slot_key": m.slot_key,
            "slot_name": m.slot_name,
            "recipe_id": m.recipe_id,
            "servings": m.servings,
            "is_locked": m.is_locked,
            "calories": m.calories,
            "protein_g": m.protein_g,
            "carbs_g": m.carbs_g,
            "fat_g": m.fat_g,
            "fibre_g": m.fibre_g,
            "cost_inr": m.cost_inr,
            "prep_time_mins": m.prep_time_mins,
            "recipe": rec_out,
            "is_consumed": m.id in consumed_planned_ids,
        })

    return {
        "id": plan.id,
        "user_id": plan.user_id,
        "plan_type": plan.plan_type,
        "plan_date": plan.plan_date,
        "title": plan.title,
        "total_calories": plan.total_calories,
        "total_protein_g": plan.total_protein_g,
        "total_carbs_g": plan.total_carbs_g,
        "total_fat_g": plan.total_fat_g,
        "total_fibre_g": plan.total_fibre_g,
        "total_cost_inr": plan.total_cost_inr,
        "utility_score": plan.utility_score,
        "nutrition_score": plan.nutrition_score,
        "budget_score": plan.budget_score,
        "taste_score": plan.taste_score,
        "variety_score": plan.variety_score,
        "practicality_score": plan.practicality_score,
        "explanation_json": plan.explanation_json or {},
        "status": plan.status,
        "created_at": plan.created_at,
        "meals": meals_out,
    }


def recalculate_plan_totals_and_utility(db: Session, plan: MealPlan, user: UserProfile) -> None:
    """
    Immediately recalculate every PlannedMeal's scaled nutrition/cost,
    total plan nutrition/cost via Pandas, and full 5-component utility + explanation.
    """
    meals = (
        db.query(PlannedMeal)
        .options(
            joinedload(PlannedMeal.recipe)
            .joinedload(Recipe.nutrition),
            joinedload(PlannedMeal.recipe)
            .joinedload(Recipe.ingredients)
            .joinedload(RecipeIngredient.ingredient),
        )
        .filter(PlannedMeal.plan_id == plan.id)
        .all()
    )
    recipes = [m.recipe for m in meals if m.recipe]
    taste_map = get_user_taste_map(db, user.id, recipes)
    pantry_map = get_usable_pantry_map(db, user.id)

    eval_items = []
    agg_rows = []
    for m in meals:
        rec = m.recipe
        if not rec:
            continue
        scaled = scale_recipe_nutrition(rec, m.servings)
        m.calories = scaled["calories"]
        m.protein_g = scaled["protein_g"]
        m.carbs_g = scaled["carbs_g"]
        m.fat_g = scaled["fat_g"]
        m.fibre_g = scaled["fibre_g"]
        m.cost_inr = scaled["cost_inr"]
        m.prep_time_mins = rec.prep_time_mins

        t_score = taste_map.get(rec.id, (0.50, {}))[0]
        p_score, p_matches, _ = compute_practicality_score(rec, user, pantry_map)
        eval_items.append({
            "recipe": rec,
            "calories": m.calories,
            "protein_g": m.protein_g,
            "carbs_g": m.carbs_g,
            "fat_g": m.fat_g,
            "fibre_g": m.fibre_g,
            "cost_inr": m.cost_inr,
            "taste_score": t_score,
            "practicality_score": p_score,
            "pantry_matches": p_matches,
        })
        agg_rows.append(scaled)

    totals = aggregate_meals_dataframe(agg_rows)
    plan.total_calories = totals["total_calories"]
    plan.total_protein_g = totals["total_protein_g"]
    plan.total_carbs_g = totals["total_carbs_g"]
    plan.total_fat_g = totals["total_fat_g"]
    plan.total_fibre_g = totals["total_fibre_g"]
    plan.total_cost_inr = totals["total_cost_inr"]

    num_days = 7 if plan.plan_type == "weekly" else 1
    eval_res = evaluate_schedule_utility(eval_items, user, num_days=num_days)
    plan.utility_score = eval_res["utility_score"]
    plan.nutrition_score = eval_res["nutrition_score"]
    plan.budget_score = eval_res["budget_score"]
    plan.taste_score = eval_res["taste_score"]
    plan.variety_score = eval_res["variety_score"]
    plan.practicality_score = eval_res["practicality_score"]

    prev_exp = plan.explanation_json or {}
    plan.explanation_json = build_plan_explanation(
        chosen_items=eval_items,
        eval_result=eval_res,
        user=user,
        solver_status=prev_exp.get("solver_status", "RECALCULATED"),
        candidates_evaluated=prev_exp.get("candidates_evaluated", len(eval_items)),
        solve_time_ms=prev_exp.get("solve_time_ms", 0.0),
        num_days=num_days,
    )
    db.flush()


def record_history_event(
    db: Session,
    user_id: int,
    event_type: str,
    summary: str,
    plan_id: int | None = None,
    recipe_id: int | None = None,
    details: dict | None = None,
) -> None:
    db.add(
        MealHistory(
            user_id=user_id,
            event_type=event_type,
            plan_id=plan_id,
            recipe_id=recipe_id,
            summary=summary,
            details_json=details or {},
        )
    )
