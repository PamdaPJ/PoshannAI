"""Nutrition Analytics Dashboard endpoint using real calculated data."""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import ConsumedMeal, MealPlan, PlannedMeal
from app.routers.helpers import get_active_user
from app.services.optimizer import DAYS_OF_WEEK

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


def _range_status(actual: float, target: float, tol_pct: float) -> str:
    if target <= 0:
        return "within"
    low = target * (1.0 - tol_pct / 100.0)
    high = target * (1.0 + tol_pct / 100.0)
    if actual < low:
        return "below"
    if actual > high:
        return "above"
    return "within"


@router.get("/dashboard")
def get_analytics_dashboard(db: Session = Depends(get_db)):
    user = get_active_user(db)
    nt = user.nutrition_target
    today_str = datetime.now(timezone.utc).date().isoformat()

    daily_plan = (
        db.query(MealPlan)
        .options(joinedload(MealPlan.meals).joinedload(PlannedMeal.recipe))
        .filter(MealPlan.user_id == user.id, MealPlan.plan_type == "daily", MealPlan.status == "active")
        .order_by(MealPlan.id.desc())
        .first()
    )
    weekly_plan = (
        db.query(MealPlan)
        .options(joinedload(MealPlan.meals).joinedload(PlannedMeal.recipe))
        .filter(MealPlan.user_id == user.id, MealPlan.plan_type == "weekly", MealPlan.status == "active")
        .order_by(MealPlan.id.desc())
        .first()
    )
    consumed_today = (
        db.query(ConsumedMeal)
        .filter(ConsumedMeal.user_id == user.id, ConsumedMeal.consumed_date == today_str)
        .all()
    )

    targets = {
        "calories": nt.calories if nt else 2100.0,
        "protein_g": nt.protein_g if nt else 80.0,
        "carbs_g": nt.carbs_g if nt else 260.0,
        "fat_g": nt.fat_g if nt else 65.0,
        "fibre_g": (nt.fibre_g or 30.0) if nt else 30.0,
    }

    planned_daily = {
        "calories": round(daily_plan.total_calories, 1) if daily_plan else 0.0,
        "protein_g": round(daily_plan.total_protein_g, 1) if daily_plan else 0.0,
        "carbs_g": round(daily_plan.total_carbs_g, 1) if daily_plan else 0.0,
        "fat_g": round(daily_plan.total_fat_g, 1) if daily_plan else 0.0,
        "fibre_g": round(daily_plan.total_fibre_g, 1) if daily_plan else 0.0,
        "cost_inr": round(daily_plan.total_cost_inr, 2) if daily_plan else 0.0,
    }

    consumed_summary = {
        "calories": round(sum(c.calories for c in consumed_today), 1),
        "protein_g": round(sum(c.protein_g for c in consumed_today), 1),
        "carbs_g": round(sum(c.carbs_g for c in consumed_today), 1),
        "fat_g": round(sum(c.fat_g for c in consumed_today), 1),
        "fibre_g": round(sum(c.fibre_g for c in consumed_today), 1),
        "cost_inr": round(sum(c.cost_inr for c in consumed_today), 2),
        "meals_logged": len(consumed_today),
    }

    statuses = {
        "calories": _range_status(planned_daily["calories"], targets["calories"], nt.calorie_tolerance_pct if nt else 12.0),
        "protein_g": _range_status(planned_daily["protein_g"], targets["protein_g"], nt.protein_tolerance_pct if nt else 18.0),
        "carbs_g": _range_status(planned_daily["carbs_g"], targets["carbs_g"], nt.carbs_tolerance_pct if nt else 22.0),
        "fat_g": _range_status(planned_daily["fat_g"], targets["fat_g"], nt.fat_tolerance_pct if nt else 22.0),
        "fibre_g": _range_status(planned_daily["fibre_g"], targets["fibre_g"], nt.fibre_tolerance_pct if nt else 30.0),
    }

    # Meal-wise nutrient & budget breakdown
    meal_wise = []
    if daily_plan:
        for m in sorted(daily_plan.meals, key=lambda x: x.id):
            meal_wise.append({
                "slot_name": m.slot_name,
                "recipe_name": m.recipe.name if m.recipe else m.slot_name,
                "calories": m.calories,
                "protein_g": m.protein_g,
                "carbs_g": m.carbs_g,
                "fat_g": m.fat_g,
                "fibre_g": m.fibre_g,
                "cost_inr": m.cost_inr,
            })

    # Weekly trends
    weekly_trends = []
    cuisine_counts: dict[str, int] = {}
    food_group_counts: dict[str, int] = {}
    unique_recipe_ids: set[int] = set()
    total_meals_in_scope = 0

    source_meals = weekly_plan.meals if weekly_plan else (daily_plan.meals if daily_plan else [])
    for m in source_meals:
        total_meals_in_scope += 1
        unique_recipe_ids.add(m.recipe_id)
        if m.recipe:
            cuisine_counts[m.recipe.cuisine] = cuisine_counts.get(m.recipe.cuisine, 0) + 1
            food_group_counts[m.recipe.food_group] = food_group_counts.get(m.recipe.food_group, 0) + 1

    if weekly_plan:
        for d_idx, d_name in enumerate(DAYS_OF_WEEK):
            dm = [m for m in weekly_plan.meals if m.day_index == d_idx]
            weekly_trends.append({
                "day": d_name[:3],
                "day_full": d_name,
                "calories": round(sum(m.calories for m in dm), 1),
                "protein_g": round(sum(m.protein_g for m in dm), 1),
                "carbs_g": round(sum(m.carbs_g for m in dm), 1),
                "fat_g": round(sum(m.fat_g for m in dm), 1),
                "cost_inr": round(sum(m.cost_inr for m in dm), 2),
                "target_calories": targets["calories"],
            })

    weekly_est_cost = round(weekly_plan.total_cost_inr, 2) if weekly_plan else round(planned_daily["cost_inr"] * 7, 2)
    avg_daily_cost = round(weekly_est_cost / 7.0, 2) if weekly_plan else planned_daily["cost_inr"]

    return {
        "targets": targets,
        "planned_daily": planned_daily,
        "consumed_today": consumed_summary,
        "statuses": statuses,
        "budget": {
            "daily_limit_inr": user.daily_budget_inr,
            "weekly_limit_inr": user.weekly_budget_inr,
            "planned_daily_inr": planned_daily["cost_inr"],
            "remaining_daily_inr": round(user.daily_budget_inr - planned_daily["cost_inr"], 2),
            "estimated_weekly_inr": weekly_est_cost,
            "avg_daily_spending_inr": avg_daily_cost,
        },
        "meal_wise": meal_wise,
        "weekly_trends": weekly_trends,
        "variety": {
            "unique_recipes": len(unique_recipe_ids),
            "total_meals": total_meals_in_scope,
            "by_cuisine": [{"name": k, "count": v} for k, v in sorted(cuisine_counts.items(), key=lambda kv: -kv[1])],
            "by_food_group": [{"name": k, "count": v} for k, v in sorted(food_group_counts.items(), key=lambda kv: -kv[1])],
        },
        "utility_scores": {
            "utility": daily_plan.utility_score if daily_plan else 0.0,
            "nutrition": daily_plan.nutrition_score if daily_plan else 0.0,
            "budget": daily_plan.budget_score if daily_plan else 0.0,
            "taste": daily_plan.taste_score if daily_plan else 0.0,
            "variety": daily_plan.variety_score if daily_plan else 0.0,
            "practicality": daily_plan.practicality_score if daily_plan else 0.0,
        },
    }
