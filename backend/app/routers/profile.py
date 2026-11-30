"""Profile, nutritional targets, meal slots, data export, and reset endpoints."""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import Base, engine, get_db
from app.models import (
    Allergy,
    ConsumedMeal,
    DietaryRestriction,
    FoodPreference,
    MealHistory,
    MealPlan,
    MealRating,
    MealSlot,
    NutritionTarget,
    PantryInventory,
    ShoppingList,
    UserProfile,
    UtilityWeight,
)
from app.routers.helpers import get_active_user, serialize_user_profile
from app.schemas import (
    EstimateTargetsRequest,
    EstimateTargetsResponse,
    MealSlotsUpdateRequest,
    ProfileUpdateRequest,
    UserProfileSchema,
)
from app.services.nutrition import estimate_nutrition_targets
from app.services.seed import seed_database

router = APIRouter(prefix="/api/profile", tags=["Profile"])


@router.get("", response_model=UserProfileSchema)
def get_profile(db: Session = Depends(get_db)):
    user = get_active_user(db)
    return serialize_user_profile(user)


@router.put("", response_model=UserProfileSchema)
def update_profile(payload: ProfileUpdateRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)

    scalar_fields = [
        "name",
        "age",
        "sex",
        "height_cm",
        "weight_kg",
        "activity_level",
        "dietary_objective",
        "daily_budget_inr",
        "weekly_budget_inr",
        "spending_preference",
        "max_prep_time_mins",
        "currency",
        "theme",
        "onboarded",
    ]
    for field in scalar_fields:
        val = getattr(payload, field)
        if val is not None:
            setattr(user, field, val)
            if field == "name":
                user.is_demo = False

    if payload.nutrition_target is not None:
        nt = user.nutrition_target or NutritionTarget(user_id=user.id)
        for k, v in payload.nutrition_target.model_dump().items():
            setattr(nt, k, v)
        if not user.nutrition_target:
            db.add(nt)

    if payload.dietary_restriction is not None:
        dr = user.dietary_restriction or DietaryRestriction(user_id=user.id)
        dr.dietary_pattern = payload.dietary_restriction.dietary_pattern
        dr.custom_exclusions_json = [
            e.strip().lower() for e in payload.dietary_restriction.custom_exclusions_json if e and e.strip()
        ]
        dr.relaxed_budget = payload.dietary_restriction.relaxed_budget
        if not user.dietary_restriction:
            db.add(dr)

    if payload.allergies is not None:
        db.query(Allergy).filter(Allergy.user_id == user.id).delete()
        seen = set()
        common = {"peanut", "tree_nut", "dairy", "egg", "gluten", "soy", "fish", "shellfish", "sesame", "mustard"}
        for raw_a in payload.allergies:
            norm = raw_a.strip().lower()
            if norm and norm not in seen:
                seen.add(norm)
                db.add(Allergy(user_id=user.id, allergen_name=norm, is_custom=(norm not in common)))

    if payload.food_preference is not None:
        fp = user.food_preference or FoodPreference(user_id=user.id)
        fp.favourite_ingredient_ids_json = payload.food_preference.favourite_ingredient_ids_json
        fp.disliked_ingredient_ids_json = payload.food_preference.disliked_ingredient_ids_json
        fp.preferred_cuisines_json = payload.food_preference.preferred_cuisines_json
        fp.preferred_categories_json = payload.food_preference.preferred_categories_json
        fp.spice_level = payload.food_preference.spice_level
        fp.prep_preference = payload.food_preference.prep_preference
        if not user.food_preference:
            db.add(fp)

    if payload.utility_weights is not None:
        uw = user.utility_weights or UtilityWeight(user_id=user.id)
        uw.w_nutrition = payload.utility_weights.w_nutrition
        uw.w_budget = payload.utility_weights.w_budget
        uw.w_taste = payload.utility_weights.w_taste
        uw.w_variety = payload.utility_weights.w_variety
        uw.w_practicality = payload.utility_weights.w_practicality
        if not user.utility_weights:
            db.add(uw)

    db.commit()
    db.refresh(user)
    return serialize_user_profile(get_active_user(db))


@router.put("/slots", response_model=UserProfileSchema)
def update_meal_slots(payload: MealSlotsUpdateRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)
    db.query(MealSlot).filter(MealSlot.user_id == user.id).delete()
    for slot in payload.slots:
        db.add(
            MealSlot(
                user_id=user.id,
                slot_key=slot.slot_key.strip().lower().replace(" ", "_"),
                display_name=slot.display_name.strip(),
                slot_order=slot.slot_order,
                target_calorie_share=slot.target_calorie_share,
                is_enabled=slot.is_enabled,
            )
        )
    db.commit()
    return serialize_user_profile(get_active_user(db))


@router.post("/estimate-targets", response_model=EstimateTargetsResponse)
def estimate_targets(payload: EstimateTargetsRequest):
    return estimate_nutrition_targets(
        age=payload.age,
        sex=payload.sex,
        height_cm=payload.height_cm,
        weight_kg=payload.weight_kg,
        activity_level=payload.activity_level,
        dietary_objective=payload.dietary_objective,
    )


@router.get("/export")
def export_user_data(db: Session = Depends(get_db)):
    user = get_active_user(db)
    plans = db.query(MealPlan).filter(MealPlan.user_id == user.id).all()
    consumed = db.query(ConsumedMeal).filter(ConsumedMeal.user_id == user.id).all()
    ratings = db.query(MealRating).filter(MealRating.user_id == user.id).all()
    pantry = db.query(PantryInventory).filter(PantryInventory.user_id == user.id).all()
    shopping = db.query(ShoppingList).filter(ShoppingList.user_id == user.id).all()
    history = db.query(MealHistory).filter(MealHistory.user_id == user.id).all()

    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "application": "PoshannAI",
        "profile": {
            "name": user.name,
            "age": user.age,
            "sex": user.sex,
            "height_cm": user.height_cm,
            "weight_kg": user.weight_kg,
            "activity_level": user.activity_level,
            "dietary_objective": user.dietary_objective,
            "daily_budget_inr": user.daily_budget_inr,
            "weekly_budget_inr": user.weekly_budget_inr,
            "nutrition_target": user.nutrition_target.__dict__ if user.nutrition_target else None,
        },
        "meal_plans_count": len(plans),
        "consumed_meals_count": len(consumed),
        "ratings": [{"recipe_id": r.recipe_id, "rating": r.rating, "feedback": r.feedback} for r in ratings],
        "pantry_items": [{"ingredient_id": p.ingredient_id, "quantity_grams": p.quantity_grams, "expiry_date": p.expiry_date} for p in pantry],
        "shopping_lists_count": len(shopping),
        "history_events": [{"event_type": h.event_type, "summary": h.summary, "created_at": h.created_at.isoformat()} for h in history],
    }


@router.post("/reset-demo", response_model=UserProfileSchema)
def reset_demo_data(db: Session = Depends(get_db)):
    seed_database(db, force_reset_demo=True)
    return serialize_user_profile(get_active_user(db))


@router.post("/reset-database", response_model=UserProfileSchema)
def reset_entire_database(confirm: bool = Query(False), db: Session = Depends(get_db)):
    if not confirm:
        raise HTTPException(status_code=400, detail="Confirmation required: pass ?confirm=true to reset database.")
    db.close()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    from app.database import SessionLocal
    fresh_db = SessionLocal()
    try:
        seed_database(fresh_db, force_reset_demo=True)
        return serialize_user_profile(get_active_user(fresh_db))
    finally:
        fresh_db.close()
