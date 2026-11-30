"""Daily and weekly meal planning, intelligent replacement, portion/lock controls, and history endpoints."""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    ConsumedMeal,
    Ingredient,
    MealHistory,
    MealPlan,
    PlannedMeal,
    Recipe,
    RecipeIngredient,
)
from app.routers.helpers import (
    get_active_user,
    recalculate_plan_totals_and_utility,
    record_history_event,
    serialize_plan,
)
from app.schemas import (
    AddCustomMealRequest,
    ConsumedMealOut,
    GeneratePlanRequest,
    LockDayRequest,
    MarkConsumedRequest,
    MealHistoryOut,
    MealPlanOut,
    PortionAdjustRequest,
    ReplaceMealRequest,
)
from app.services.nutrition import scale_recipe_nutrition
from app.services.optimizer import (
    DAYS_OF_WEEK,
    InfeasiblePlanError,
    optimize_daily_plan,
    optimize_weekly_plan,
)

router = APIRouter(prefix="/api/plans", tags=["Meal Plans"])


def _load_plan(db: Session, plan_id: int, user_id: int) -> MealPlan | None:
    return (
        db.query(MealPlan)
        .options(
            joinedload(MealPlan.meals)
            .joinedload(PlannedMeal.recipe)
            .joinedload(Recipe.nutrition),
            joinedload(MealPlan.meals)
            .joinedload(PlannedMeal.recipe)
            .joinedload(Recipe.ingredients)
            .joinedload(RecipeIngredient.ingredient)
            .joinedload(Ingredient.price),
            joinedload(MealPlan.meals)
            .joinedload(PlannedMeal.recipe)
            .joinedload(Recipe.ratings),
        )
        .filter(MealPlan.id == plan_id, MealPlan.user_id == user_id)
        .first()
    )


def _get_active_plan(db: Session, user_id: int, plan_type: str) -> MealPlan | None:
    return (
        db.query(MealPlan)
        .options(
            joinedload(MealPlan.meals)
            .joinedload(PlannedMeal.recipe)
            .joinedload(Recipe.nutrition),
            joinedload(MealPlan.meals)
            .joinedload(PlannedMeal.recipe)
            .joinedload(Recipe.ingredients)
            .joinedload(RecipeIngredient.ingredient)
            .joinedload(Ingredient.price),
            joinedload(MealPlan.meals)
            .joinedload(PlannedMeal.recipe)
            .joinedload(Recipe.ratings),
        )
        .filter(MealPlan.user_id == user_id, MealPlan.plan_type == plan_type, MealPlan.status == "active")
        .order_by(MealPlan.id.desc())
        .first()
    )


@router.get("/active", response_model=MealPlanOut | None)
def get_active_plan(plan_type: str = Query("daily", pattern="^(daily|weekly)$"), db: Session = Depends(get_db)):
    user = get_active_user(db)
    plan = _get_active_plan(db, user.id, plan_type)
    if not plan:
        return None
    return serialize_plan(db, plan, user.id)


@router.post("/daily/generate", response_model=MealPlanOut)
def generate_daily_plan(payload: GeneratePlanRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)
    plan_date = payload.plan_date or datetime.now(timezone.utc).date().isoformat()
    current = _get_active_plan(db, user.id, "daily")
    locked_meals = [m for m in (current.meals if current else []) if m.is_locked] if payload.respect_locks else []

    try:
        result = optimize_daily_plan(
            db=db,
            user=user,
            locked_meals=locked_meals,
            seed_offset=payload.seed_offset,
        )
    except InfeasiblePlanError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "message": exc.reason,
                "conflicts": exc.conflicts,
                "suggestions": exc.suggestions,
            },
        )

    if current:
        current.status = "archived"

    ev = result["evaluation"]
    totals = ev["totals"]
    plan = MealPlan(
        user_id=user.id,
        plan_type="daily",
        plan_date=plan_date,
        title=f"Daily Plan ({plan_date})",
        total_calories=totals["calories"],
        total_protein_g=totals["protein_g"],
        total_carbs_g=totals["carbs_g"],
        total_fat_g=totals["fat_g"],
        total_fibre_g=totals["fibre_g"],
        total_cost_inr=totals["cost_inr"],
        utility_score=ev["utility_score"],
        nutrition_score=ev["nutrition_score"],
        budget_score=ev["budget_score"],
        taste_score=ev["taste_score"],
        variety_score=ev["variety_score"],
        practicality_score=ev["practicality_score"],
        explanation_json=result["explanation"],
        status="active",
    )
    db.add(plan)
    db.flush()

    for item in result["chosen"]:
        slot = item["slot"]
        db.add(
            PlannedMeal(
                plan_id=plan.id,
                day_index=0,
                day_name="Today",
                slot_id=slot.id,
                slot_key=slot.slot_key,
                slot_name=slot.display_name,
                recipe_id=item["recipe"].id,
                servings=item["servings"],
                is_locked=item["is_locked"],
                calories=item["calories"],
                protein_g=item["protein_g"],
                carbs_g=item["carbs_g"],
                fat_g=item["fat_g"],
                fibre_g=item["fibre_g"],
                cost_inr=item["cost_inr"],
                prep_time_mins=item["prep_time_mins"],
            )
        )

    record_history_event(
        db,
        user.id,
        "plan_generated",
        f"Generated daily plan for {plan_date} (Utility {ev['utility_score'] * 100:.1f}%)",
        plan_id=plan.id,
        details={"calories": totals["calories"], "cost_inr": totals["cost_inr"], "utility_score": ev["utility_score"]},
    )
    db.commit()
    return serialize_plan(db, _load_plan(db, plan.id, user.id), user.id)


@router.post("/weekly/generate", response_model=MealPlanOut)
def generate_weekly_plan(payload: GeneratePlanRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)
    plan_date = payload.plan_date or datetime.now(timezone.utc).date().isoformat()
    current = _get_active_plan(db, user.id, "weekly")
    locked_by_day: dict[int, list[PlannedMeal]] = {}
    if current and payload.respect_locks:
        for m in current.meals:
            if m.is_locked:
                locked_by_day.setdefault(m.day_index, []).append(m)

    try:
        result = optimize_weekly_plan(
            db=db,
            user=user,
            locked_meals_by_day=locked_by_day,
            seed_offset=payload.seed_offset,
        )
    except InfeasiblePlanError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "message": exc.reason,
                "conflicts": exc.conflicts,
                "suggestions": exc.suggestions,
            },
        )

    if current:
        current.status = "archived"

    ev = result["evaluation"]
    totals = ev["totals"]
    plan = MealPlan(
        user_id=user.id,
        plan_type="weekly",
        plan_date=plan_date,
        title=f"Weekly Plan (Week of {plan_date})",
        total_calories=totals["calories"],
        total_protein_g=totals["protein_g"],
        total_carbs_g=totals["carbs_g"],
        total_fat_g=totals["fat_g"],
        total_fibre_g=totals["fibre_g"],
        total_cost_inr=totals["cost_inr"],
        utility_score=ev["utility_score"],
        nutrition_score=ev["nutrition_score"],
        budget_score=ev["budget_score"],
        taste_score=ev["taste_score"],
        variety_score=ev["variety_score"],
        practicality_score=ev["practicality_score"],
        explanation_json=result["explanation"],
        status="active",
    )
    db.add(plan)
    db.flush()

    for item in result["chosen"]:
        slot = item["slot"]
        db.add(
            PlannedMeal(
                plan_id=plan.id,
                day_index=item["day_index"],
                day_name=item["day_name"],
                slot_id=slot.id,
                slot_key=slot.slot_key,
                slot_name=slot.display_name,
                recipe_id=item["recipe"].id,
                servings=item["servings"],
                is_locked=item["is_locked"],
                calories=item["calories"],
                protein_g=item["protein_g"],
                carbs_g=item["carbs_g"],
                fat_g=item["fat_g"],
                fibre_g=item["fibre_g"],
                cost_inr=item["cost_inr"],
                prep_time_mins=item["prep_time_mins"],
            )
        )

    record_history_event(
        db,
        user.id,
        "plan_generated",
        f"Generated 7-day weekly plan (Utility {ev['utility_score'] * 100:.1f}%)",
        plan_id=plan.id,
        details={"calories": totals["calories"], "cost_inr": totals["cost_inr"], "utility_score": ev["utility_score"]},
    )
    db.commit()
    return serialize_plan(db, _load_plan(db, plan.id, user.id), user.id)


@router.post("/weekly/{plan_id}/regenerate-day/{day_index}", response_model=MealPlanOut)
def regenerate_weekly_day(plan_id: int, day_index: int, db: Session = Depends(get_db)):
    if not (0 <= day_index <= 6):
        raise HTTPException(status_code=400, detail="day_index must be between 0 (Monday) and 6 (Sunday).")
    user = get_active_user(db)
    plan = _load_plan(db, plan_id, user.id)
    if not plan or plan.plan_type != "weekly":
        raise HTTPException(status_code=404, detail="Weekly plan not found.")

    day_meals = [m for m in plan.meals if m.day_index == day_index]
    locked_day_meals = [m for m in day_meals if m.is_locked]
    other_days = [m for m in plan.meals if m.day_index != day_index]

    weekly_counts: dict[int, int] = {}
    prev_day_ids: set[int] = set()
    for m in other_days:
        weekly_counts[m.recipe_id] = weekly_counts.get(m.recipe_id, 0) + 1
        if abs(m.day_index - day_index) == 1:
            prev_day_ids.add(m.recipe_id)

    try:
        result = optimize_daily_plan(
            db=db,
            user=user,
            locked_meals=locked_day_meals,
            seed_offset=day_index + 3,
            prev_day_recipe_ids=prev_day_ids,
            weekly_recipe_counts=weekly_counts,
        )
    except InfeasiblePlanError as exc:
        raise HTTPException(
            status_code=422,
            detail={"message": exc.reason, "conflicts": exc.conflicts, "suggestions": exc.suggestions},
        )

    for m in day_meals:
        db.delete(m)
    db.flush()

    day_name = DAYS_OF_WEEK[day_index]
    for item in result["chosen"]:
        slot = item["slot"]
        db.add(
            PlannedMeal(
                plan_id=plan.id,
                day_index=day_index,
                day_name=day_name,
                slot_id=slot.id,
                slot_key=slot.slot_key,
                slot_name=slot.display_name,
                recipe_id=item["recipe"].id,
                servings=item["servings"],
                is_locked=item["is_locked"],
                calories=item["calories"],
                protein_g=item["protein_g"],
                carbs_g=item["carbs_g"],
                fat_g=item["fat_g"],
                fibre_g=item["fibre_g"],
                cost_inr=item["cost_inr"],
                prep_time_mins=item["prep_time_mins"],
            )
        )

    db.flush()
    recalculate_plan_totals_and_utility(db, plan, user)
    record_history_event(db, user.id, "plan_generated", f"Regenerated {day_name} in weekly plan", plan_id=plan.id)
    db.commit()
    return serialize_plan(db, _load_plan(db, plan.id, user.id), user.id)


@router.post("/weekly/{plan_id}/lock-day/{day_index}", response_model=MealPlanOut)
def lock_weekly_day(plan_id: int, day_index: int, payload: LockDayRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)
    plan = _load_plan(db, plan_id, user.id)
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found.")
    for m in plan.meals:
        if m.day_index == day_index:
            m.is_locked = payload.is_locked
    db.commit()
    return serialize_plan(db, _load_plan(db, plan.id, user.id), user.id)


@router.post("/meals/{meal_id}/replace", response_model=MealPlanOut)
def replace_meal(meal_id: int, payload: ReplaceMealRequest, db: Session = Depends(get_db)):
    """
    Intelligent Meal Replacement:
    Evaluates the remaining nutrition, remaining budget, variety, and taste of the day's other meals
    to select the optimal replacement for this slot (or reoptimizes unlocked slots if requested).
    """
    user = get_active_user(db)
    target_meal = db.query(PlannedMeal).filter(PlannedMeal.id == meal_id).first()
    if not target_meal:
        raise HTTPException(status_code=404, detail="Planned meal not found.")
    plan = _load_plan(db, target_meal.plan_id, user.id)
    if not plan:
        raise HTTPException(status_code=404, detail="Parent plan not found.")

    day_meals = [m for m in plan.meals if m.day_index == target_meal.day_index]
    old_recipe_name = target_meal.recipe.name if target_meal.recipe else "Meal"

    if payload.preferred_recipe_id:
        rec = db.query(Recipe).options(joinedload(Recipe.nutrition)).filter(Recipe.id == payload.preferred_recipe_id).first()
        if not rec:
            raise HTTPException(status_code=404, detail="Preferred recipe not found.")
        user_allergens = {a.allergen_name.lower() for a in (user.allergies or [])}
        if user_allergens & {a.lower() for a in (rec.allergens_json or [])}:
            raise HTTPException(status_code=422, detail="Selected recipe contains a registered allergen.")
        target_meal.recipe_id = rec.id
        target_meal.servings = 1.0
        scaled = scale_recipe_nutrition(rec, 1.0)
        target_meal.calories = scaled["calories"]
        target_meal.protein_g = scaled["protein_g"]
        target_meal.carbs_g = scaled["carbs_g"]
        target_meal.fat_g = scaled["fat_g"]
        target_meal.fibre_g = scaled["fibre_g"]
        target_meal.cost_inr = scaled["cost_inr"]
        target_meal.prep_time_mins = rec.prep_time_mins
        new_recipe_name = rec.name
    else:
        if payload.reoptimize_rest:
            locked_for_day = [m for m in day_meals if m.is_locked and m.id != target_meal.id]
        else:
            locked_for_day = [m for m in day_meals if m.id != target_meal.id]

        try:
            result = optimize_daily_plan(
                db=db,
                user=user,
                locked_meals=locked_for_day,
                exclude_slot_recipe=(target_meal.slot_key, target_meal.recipe_id),
            )
        except InfeasiblePlanError as exc:
            raise HTTPException(
                status_code=422,
                detail={"message": exc.reason, "conflicts": exc.conflicts, "suggestions": exc.suggestions},
            )

        new_recipe_name = old_recipe_name
        chosen_by_slot = {item["slot"].slot_key: item for item in result["chosen"]}
        for m in day_meals:
            if m.slot_key in chosen_by_slot:
                item = chosen_by_slot[m.slot_key]
                m.recipe_id = item["recipe"].id
                m.servings = item["servings"]
                m.calories = item["calories"]
                m.protein_g = item["protein_g"]
                m.carbs_g = item["carbs_g"]
                m.fat_g = item["fat_g"]
                m.fibre_g = item["fibre_g"]
                m.cost_inr = item["cost_inr"]
                m.prep_time_mins = item["prep_time_mins"]
                if m.id == target_meal.id:
                    new_recipe_name = item["recipe"].name

    db.flush()
    recalculate_plan_totals_and_utility(db, plan, user)
    record_history_event(
        db,
        user.id,
        "meal_replaced",
        f"Replaced '{old_recipe_name}' in {target_meal.slot_name} with '{new_recipe_name}'",
        plan_id=plan.id,
        recipe_id=target_meal.recipe_id,
    )
    db.commit()
    return serialize_plan(db, _load_plan(db, plan.id, user.id), user.id)


@router.patch("/meals/{meal_id}/portion", response_model=MealPlanOut)
def adjust_meal_portion(meal_id: int, payload: PortionAdjustRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)
    meal = db.query(PlannedMeal).options(joinedload(PlannedMeal.recipe)).filter(PlannedMeal.id == meal_id).first()
    if not meal:
        raise HTTPException(status_code=404, detail="Planned meal not found.")
    plan = _load_plan(db, meal.plan_id, user.id)
    if not plan:
        raise HTTPException(status_code=404, detail="Parent plan not found.")

    old_servings = meal.servings
    meal.servings = payload.servings
    db.flush()
    recalculate_plan_totals_and_utility(db, plan, user)
    record_history_event(
        db,
        user.id,
        "portion_adjusted",
        f"Adjusted '{meal.recipe.name if meal.recipe else meal.slot_name}' servings from {old_servings}x to {payload.servings}x",
        plan_id=plan.id,
        recipe_id=meal.recipe_id,
    )
    db.commit()
    return serialize_plan(db, _load_plan(db, plan.id, user.id), user.id)


@router.patch("/meals/{meal_id}/lock", response_model=MealPlanOut)
def toggle_lock_meal(meal_id: int, db: Session = Depends(get_db)):
    user = get_active_user(db)
    meal = db.query(PlannedMeal).filter(PlannedMeal.id == meal_id).first()
    if not meal:
        raise HTTPException(status_code=404, detail="Planned meal not found.")
    plan = _load_plan(db, meal.plan_id, user.id)
    if not plan:
        raise HTTPException(status_code=404, detail="Parent plan not found.")
    meal.is_locked = not meal.is_locked
    db.commit()
    return serialize_plan(db, _load_plan(db, plan.id, user.id), user.id)


@router.post("/meals/{meal_id}/consume", response_model=ConsumedMealOut)
def mark_meal_consumed(meal_id: int, payload: MarkConsumedRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)
    meal = (
        db.query(PlannedMeal)
        .options(joinedload(PlannedMeal.recipe).joinedload(Recipe.nutrition))
        .filter(PlannedMeal.id == meal_id)
        .first()
    )
    if not meal:
        raise HTTPException(status_code=404, detail="Planned meal not found.")

    servings = payload.servings if payload.servings is not None else meal.servings
    scaled = scale_recipe_nutrition(meal.recipe, servings) if meal.recipe else {
        "calories": meal.calories,
        "protein_g": meal.protein_g,
        "carbs_g": meal.carbs_g,
        "fat_g": meal.fat_g,
        "fibre_g": meal.fibre_g,
        "cost_inr": meal.cost_inr,
    }
    c_date = payload.consumed_date or datetime.now(timezone.utc).date().isoformat()
    consumed = ConsumedMeal(
        user_id=user.id,
        planned_meal_id=meal.id,
        recipe_id=meal.recipe_id,
        consumed_date=c_date,
        slot_name=meal.slot_name,
        servings=servings,
        calories=scaled["calories"],
        protein_g=scaled["protein_g"],
        carbs_g=scaled["carbs_g"],
        fat_g=scaled["fat_g"],
        fibre_g=scaled["fibre_g"],
        cost_inr=scaled["cost_inr"],
        notes=payload.notes,
    )
    db.add(consumed)
    record_history_event(
        db,
        user.id,
        "meal_consumed",
        f"Marked '{meal.recipe.name if meal.recipe else meal.slot_name}' ({servings}x) as eaten",
        plan_id=meal.plan_id,
        recipe_id=meal.recipe_id,
    )
    db.commit()
    db.refresh(consumed)
    return {
        "id": consumed.id,
        "planned_meal_id": consumed.planned_meal_id,
        "recipe_id": consumed.recipe_id,
        "recipe_name": meal.recipe.name if meal.recipe else "",
        "consumed_date": consumed.consumed_date,
        "slot_name": consumed.slot_name,
        "servings": consumed.servings,
        "calories": consumed.calories,
        "protein_g": consumed.protein_g,
        "carbs_g": consumed.carbs_g,
        "fat_g": consumed.fat_g,
        "fibre_g": consumed.fibre_g,
        "cost_inr": consumed.cost_inr,
        "notes": consumed.notes,
        "logged_at": consumed.logged_at,
    }


@router.post("/{plan_id}/custom-meal", response_model=MealPlanOut)
def add_custom_meal_to_plan(plan_id: int, payload: AddCustomMealRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)
    plan = _load_plan(db, plan_id, user.id)
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found.")
    rec = db.query(Recipe).options(joinedload(Recipe.nutrition)).filter(Recipe.id == payload.recipe_id).first()
    if not rec:
        raise HTTPException(status_code=404, detail="Recipe not found.")

    user_allergens = {a.allergen_name.lower() for a in (user.allergies or [])}
    if user_allergens & {a.lower() for a in (rec.allergens_json or [])}:
        raise HTTPException(status_code=422, detail="Cannot add meal: recipe contains a registered allergen.")

    scaled = scale_recipe_nutrition(rec, payload.servings)
    day_name = "Today" if plan.plan_type == "daily" else DAYS_OF_WEEK[payload.day_index]
    slot_obj = next((s for s in user.meal_slots if s.slot_key == payload.slot_key), None)
    slot_name = payload.slot_name or (slot_obj.display_name if slot_obj else payload.slot_key.replace("_", " ").title())

    db.add(
        PlannedMeal(
            plan_id=plan.id,
            day_index=payload.day_index if plan.plan_type == "weekly" else 0,
            day_name=day_name,
            slot_id=slot_obj.id if slot_obj else None,
            slot_key=payload.slot_key,
            slot_name=slot_name,
            recipe_id=rec.id,
            servings=payload.servings,
            is_locked=False,
            calories=scaled["calories"],
            protein_g=scaled["protein_g"],
            carbs_g=scaled["carbs_g"],
            fat_g=scaled["fat_g"],
            fibre_g=scaled["fibre_g"],
            cost_inr=scaled["cost_inr"],
            prep_time_mins=rec.prep_time_mins,
        )
    )
    db.flush()
    recalculate_plan_totals_and_utility(db, plan, user)
    record_history_event(
        db,
        user.id,
        "custom_meal_added",
        f"Added '{rec.name}' ({payload.servings}x) to {slot_name}",
        plan_id=plan.id,
        recipe_id=rec.id,
    )
    db.commit()
    return serialize_plan(db, _load_plan(db, plan.id, user.id), user.id)


@router.delete("/meals/{meal_id}", response_model=MealPlanOut)
def remove_meal_from_plan(meal_id: int, db: Session = Depends(get_db)):
    user = get_active_user(db)
    meal = db.query(PlannedMeal).filter(PlannedMeal.id == meal_id).first()
    if not meal:
        raise HTTPException(status_code=404, detail="Planned meal not found.")
    plan_id = meal.plan_id
    db.delete(meal)
    db.flush()
    plan = _load_plan(db, plan_id, user.id)
    recalculate_plan_totals_and_utility(db, plan, user)
    db.commit()
    return serialize_plan(db, _load_plan(db, plan.id, user.id), user.id)


@router.get("/history")
def get_meal_history(db: Session = Depends(get_db)):
    user = get_active_user(db)
    plans = (
        db.query(MealPlan)
        .options(
            joinedload(MealPlan.meals).joinedload(PlannedMeal.recipe).joinedload(Recipe.nutrition),
            joinedload(MealPlan.meals).joinedload(PlannedMeal.recipe).joinedload(Recipe.ingredients).joinedload(RecipeIngredient.ingredient),
            joinedload(MealPlan.meals).joinedload(PlannedMeal.recipe).joinedload(Recipe.ratings),
        )
        .filter(MealPlan.user_id == user.id)
        .order_by(MealPlan.created_at.desc())
        .limit(20)
        .all()
    )
    consumed = (
        db.query(ConsumedMeal)
        .options(joinedload(ConsumedMeal.recipe))
        .filter(ConsumedMeal.user_id == user.id)
        .order_by(ConsumedMeal.logged_at.desc())
        .limit(50)
        .all()
    )
    events = (
        db.query(MealHistory)
        .filter(MealHistory.user_id == user.id)
        .order_by(MealHistory.created_at.desc())
        .limit(60)
        .all()
    )
    return {
        "plans": [serialize_plan(db, p, user.id) for p in plans],
        "consumed_meals": [
            ConsumedMealOut(
                id=c.id,
                planned_meal_id=c.planned_meal_id,
                recipe_id=c.recipe_id,
                recipe_name=c.recipe.name if c.recipe else "",
                consumed_date=c.consumed_date,
                slot_name=c.slot_name,
                servings=c.servings,
                calories=c.calories,
                protein_g=c.protein_g,
                carbs_g=c.carbs_g,
                fat_g=c.fat_g,
                fibre_g=c.fibre_g,
                cost_inr=c.cost_inr,
                notes=c.notes,
                logged_at=c.logged_at,
            )
            for c in consumed
        ],
        "events": [MealHistoryOut.model_validate(e) for e in events],
    }


@router.delete("/consumed/{consumed_id}")
def delete_consumed_meal(consumed_id: int, db: Session = Depends(get_db)):
    user = get_active_user(db)
    row = db.query(ConsumedMeal).filter(ConsumedMeal.id == consumed_id, ConsumedMeal.user_id == user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Consumed entry not found.")
    db.delete(row)
    db.commit()
    return {"deleted": True, "consumed_id": consumed_id}
