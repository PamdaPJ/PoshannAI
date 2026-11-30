"""Ingredients, Recipes, and Taste Rating endpoints."""
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    Ingredient,
    IngredientPrice,
    MealRating,
    Recipe,
    RecipeIngredient,
)
from app.routers.helpers import get_active_user, record_history_event, serialize_recipe
from app.schemas import (
    IngredientCreateRequest,
    IngredientSchema,
    IngredientUpdateRequest,
    MealRatingOut,
    MealRatingRequest,
    RecipeCreateRequest,
    RecipeOut,
)
from app.services.nutrition import recalculate_all_recipes, recalculate_recipe_nutrition
from app.services.preferences import get_user_taste_map

router = APIRouter(prefix="/api", tags=["Recipes & Ingredients"])


@router.get("/ingredients", response_model=list[IngredientSchema])
def list_ingredients(
    search: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    q = db.query(Ingredient).options(joinedload(Ingredient.price))
    if category and category != "all":
        q = q.filter(Ingredient.category == category)
    items = q.order_by(Ingredient.category, Ingredient.name).all()
    if search:
        s = search.lower().strip()
        items = [i for i in items if s in i.name.lower() or s in i.category.lower()]
    return items


@router.post("/ingredients", response_model=IngredientSchema, status_code=201)
def create_ingredient(payload: IngredientCreateRequest, db: Session = Depends(get_db)):
    if db.query(Ingredient).filter(Ingredient.name == payload.name.strip()).first():
        raise HTTPException(status_code=400, detail="An ingredient with this name already exists.")
    ing = Ingredient(
        name=payload.name.strip(),
        category=payload.category.strip(),
        calories_per_100g=payload.calories_per_100g,
        protein_per_100g=payload.protein_per_100g,
        carbs_per_100g=payload.carbs_per_100g,
        fat_per_100g=payload.fat_per_100g,
        fibre_per_100g=payload.fibre_per_100g,
        allergens_json=[a.lower().strip() for a in payload.allergens if a.strip()],
        dietary_class=payload.dietary_class,
        is_jain_friendly=payload.is_jain_friendly,
        data_source=payload.data_source,
        verification_status=payload.verification_status,
        default_unit=payload.default_unit,
        grams_per_unit=payload.grams_per_unit,
    )
    db.add(ing)
    db.flush()
    db.add(
        IngredientPrice(
            ingredient_id=ing.id,
            price_per_100g_inr=payload.price_per_100g_inr,
            market_note="User-entered price",
            is_estimated=True,
        )
    )
    db.commit()
    db.refresh(ing)
    return ing


@router.put("/ingredients/{ingredient_id}", response_model=IngredientSchema)
def update_ingredient(ingredient_id: int, payload: IngredientUpdateRequest, db: Session = Depends(get_db)):
    ing = db.query(Ingredient).options(joinedload(Ingredient.price)).filter(Ingredient.id == ingredient_id).first()
    if not ing:
        raise HTTPException(status_code=404, detail="Ingredient not found.")

    for field in ["name", "category", "calories_per_100g", "protein_per_100g", "carbs_per_100g", "fat_per_100g", "fibre_per_100g"]:
        val = getattr(payload, field)
        if val is not None:
            setattr(ing, field, val)

    if payload.price_per_100g_inr is not None:
        if ing.price:
            ing.price.price_per_100g_inr = payload.price_per_100g_inr
            if payload.market_note:
                ing.price.market_note = payload.market_note
        else:
            db.add(
                IngredientPrice(
                    ingredient_id=ing.id,
                    price_per_100g_inr=payload.price_per_100g_inr,
                    market_note=payload.market_note or "Updated retail price",
                    is_estimated=True,
                )
            )
    db.flush()
    recalculate_all_recipes(db)
    db.refresh(ing)
    return ing


@router.get("/recipes", response_model=list[RecipeOut])
def list_recipes(
    search: Optional[str] = Query(None),
    meal_category: Optional[str] = Query(None),
    cuisine: Optional[str] = Query(None),
    dietary_class: Optional[str] = Query(None),
    max_calories: Optional[float] = Query(None),
    min_protein: Optional[float] = Query(None),
    max_price: Optional[float] = Query(None),
    max_prep_time: Optional[int] = Query(None),
    exclude_allergen: Optional[str] = Query(None),
    ingredient_id: Optional[int] = Query(None),
    favourites_only: bool = Query(False),
    db: Session = Depends(get_db),
):
    user = get_active_user(db)
    recipes = (
        db.query(Recipe)
        .options(
            joinedload(Recipe.nutrition),
            joinedload(Recipe.ratings),
            joinedload(Recipe.ingredients).joinedload(RecipeIngredient.ingredient).joinedload(Ingredient.price),
        )
        .order_by(Recipe.name)
        .all()
    )
    taste_map = get_user_taste_map(db, user.id, recipes)

    filtered = []
    excl_list = [a.strip().lower() for a in (exclude_allergen or "").split(",") if a.strip()]
    for r in recipes:
        if meal_category and meal_category != "all" and r.meal_category != meal_category:
            continue
        if cuisine and cuisine != "all" and r.cuisine != cuisine:
            continue
        if dietary_class and dietary_class != "all":
            if dietary_class == "jain_friendly":
                if not r.is_jain_friendly:
                    continue
            elif dietary_class not in (r.dietary_tags_json or []):
                continue
        if favourites_only and not r.is_favourite:
            continue
        if max_prep_time is not None and r.prep_time_mins > max_prep_time:
            continue
        if r.nutrition:
            if max_calories is not None and r.nutrition.calories_per_serving > max_calories:
                continue
            if min_protein is not None and r.nutrition.protein_per_serving < min_protein:
                continue
            if max_price is not None and r.nutrition.estimated_cost_per_serving_inr > max_price:
                continue
        if excl_list:
            r_allergens = {a.lower() for a in (r.allergens_json or [])}
            if any(ea in r_allergens for ea in excl_list):
                continue
        if ingredient_id is not None:
            if not any(ri.ingredient_id == ingredient_id for ri in (r.ingredients or [])):
                continue
        if search:
            s = search.lower().strip()
            ing_text = " ".join((ri.ingredient.name.lower() for ri in (r.ingredients or []) if ri.ingredient))
            if s not in r.name.lower() and s not in r.description.lower() and s not in ing_text and s not in r.cuisine.lower():
                continue
        t_score = taste_map.get(r.id, (0.50, {}))[0]
        filtered.append(serialize_recipe(db, r, user_id=user.id, taste_score=t_score))

    return filtered


@router.get("/recipes/{recipe_id}", response_model=RecipeOut)
def get_recipe(recipe_id: int, db: Session = Depends(get_db)):
    user = get_active_user(db)
    r = (
        db.query(Recipe)
        .options(
            joinedload(Recipe.nutrition),
            joinedload(Recipe.ratings),
            joinedload(Recipe.ingredients).joinedload(RecipeIngredient.ingredient).joinedload(Ingredient.price),
        )
        .filter(Recipe.id == recipe_id)
        .first()
    )
    if not r:
        raise HTTPException(status_code=404, detail="Recipe not found.")
    taste_map = get_user_taste_map(db, user.id, [r])
    return serialize_recipe(db, r, user_id=user.id, taste_score=taste_map.get(r.id, (0.50, {}))[0])


@router.post("/recipes", response_model=RecipeOut, status_code=201)
def create_recipe(payload: RecipeCreateRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)
    if db.query(Recipe).filter(Recipe.name == payload.name.strip()).first():
        raise HTTPException(status_code=400, detail="A recipe with this name already exists.")

    recipe = Recipe(
        name=payload.name.strip(),
        description=payload.description.strip(),
        meal_category=payload.meal_category,
        eligible_slots_json=payload.eligible_slots,
        cuisine=payload.cuisine,
        servings=payload.servings,
        serving_label=payload.serving_label,
        cooking_yield_factor=payload.cooking_yield_factor,
        prep_time_mins=payload.prep_time_mins,
        cook_time_mins=payload.cook_time_mins,
        difficulty=payload.difficulty,
        spice_level=payload.spice_level,
        equipment_json=payload.equipment,
        primary_ingredient=payload.primary_ingredient,
        food_group=payload.food_group,
        instructions_json=payload.instructions,
        image_key=payload.image_key,
        is_custom=True,
    )
    db.add(recipe)
    db.flush()

    for item in payload.ingredients:
        ing = db.query(Ingredient).filter(Ingredient.id == item.ingredient_id).first()
        if not ing:
            raise HTTPException(status_code=400, detail=f"Ingredient {item.ingredient_id} does not exist.")
        db.add(
            RecipeIngredient(
                recipe_id=recipe.id,
                ingredient_id=item.ingredient_id,
                quantity_grams=item.quantity_grams,
                display_quantity=item.display_quantity,
                is_optional=item.is_optional,
            )
        )

    db.flush()
    recalculate_recipe_nutrition(db, recipe)
    db.commit()
    return get_recipe(recipe.id, db)


@router.delete("/recipes/{recipe_id}")
def delete_recipe(recipe_id: int, db: Session = Depends(get_db)):
    r = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Recipe not found.")
    if not r.is_custom:
        raise HTTPException(status_code=400, detail="Built-in Indian dataset recipes cannot be deleted; only custom recipes can.")
    db.delete(r)
    db.commit()
    return {"deleted": True, "recipe_id": recipe_id}


@router.post("/recipes/{recipe_id}/favourite")
def toggle_favourite(recipe_id: int, db: Session = Depends(get_db)):
    r = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Recipe not found.")
    r.is_favourite = not r.is_favourite
    db.commit()
    return {"recipe_id": r.id, "is_favourite": r.is_favourite}


@router.get("/ratings", response_model=list[MealRatingOut])
def list_ratings(db: Session = Depends(get_db)):
    user = get_active_user(db)
    rows = (
        db.query(MealRating)
        .options(joinedload(MealRating.recipe))
        .filter(MealRating.user_id == user.id)
        .order_by(MealRating.rated_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "recipe_id": r.recipe_id,
            "recipe_name": r.recipe.name if r.recipe else "",
            "rating": r.rating,
            "feedback": r.feedback,
            "was_consumed": r.was_consumed,
            "rated_at": r.rated_at,
        }
        for r in rows
    ]


@router.post("/ratings", response_model=MealRatingOut, status_code=201)
def add_or_update_rating(payload: MealRatingRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)
    rec = db.query(Recipe).filter(Recipe.id == payload.recipe_id).first()
    if not rec:
        raise HTTPException(status_code=404, detail="Recipe not found.")

    rating = MealRating(
        user_id=user.id,
        recipe_id=payload.recipe_id,
        rating=payload.rating,
        feedback=payload.feedback,
        was_consumed=payload.was_consumed,
    )
    db.add(rating)
    record_history_event(
        db,
        user.id,
        "rating_added",
        f"Rated '{rec.name}' {payload.rating}/5",
        recipe_id=rec.id,
        details={"rating": payload.rating, "feedback": payload.feedback},
    )
    db.commit()
    db.refresh(rating)
    return {
        "id": rating.id,
        "recipe_id": rating.recipe_id,
        "recipe_name": rec.name,
        "rating": rating.rating,
        "feedback": rating.feedback,
        "was_consumed": rating.was_consumed,
        "rated_at": rating.rated_at,
    }


@router.put("/ratings/{rating_id}", response_model=MealRatingOut)
def edit_rating(rating_id: int, payload: MealRatingRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)
    row = db.query(MealRating).options(joinedload(MealRating.recipe)).filter(MealRating.id == rating_id, MealRating.user_id == user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Rating not found.")
    row.rating = payload.rating
    row.feedback = payload.feedback
    row.was_consumed = payload.was_consumed
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "recipe_id": row.recipe_id,
        "recipe_name": row.recipe.name if row.recipe else "",
        "rating": row.rating,
        "feedback": row.feedback,
        "was_consumed": row.was_consumed,
        "rated_at": row.rated_at,
    }


@router.delete("/ratings/{rating_id}")
def delete_rating(rating_id: int, db: Session = Depends(get_db)):
    user = get_active_user(db)
    row = db.query(MealRating).filter(MealRating.id == rating_id, MealRating.user_id == user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Rating not found.")
    db.delete(row)
    db.commit()
    return {"deleted": True, "rating_id": rating_id}
