"""Explainable taste preference learning using weighted moving average of user ratings."""
from datetime import datetime, timezone
import math
from sqlalchemy.orm import Session

from app.models import FoodPreference, MealRating, Recipe


def compute_learned_recipe_rating_score(ratings: list[MealRating], now: datetime | None = None) -> float | None:
    """
    Compute a recency-weighted moving average (WMA) taste score in [0.0, 1.0] from MealRating rows.
    - Ratings 1..5 map linearly to [0.0, 1.0] via (rating - 1) / 4.
    - Exponential recency decay with half-life ~30 days gives newer feedback greater influence.
    - Consumed meals receive full weight (1.0), unconsumed ratings receive 0.65.
    Returns None if the recipe has never been rated (so neutral 0.50 can be applied).
    """
    if not ratings:
        return None
    ref = now or datetime.now(timezone.utc)
    weighted_sum = 0.0
    weight_total = 0.0
    for r in ratings:
        rated_at = r.rated_at
        if rated_at.tzinfo is None:
            rated_at = rated_at.replace(tzinfo=timezone.utc)
        days_ago = max((ref - rated_at).total_seconds() / 86400.0, 0.0)
        recency_w = math.exp(-days_ago / 30.0)
        consumed_w = 1.0 if r.was_consumed else 0.65
        w = recency_w * consumed_w
        norm_score = (float(r.rating) - 1.0) / 4.0  # 1->0.0, 3->0.5, 5->1.0
        weighted_sum += norm_score * w
        weight_total += w

    if weight_total <= 0:
        return None
    return round(min(max(weighted_sum / weight_total, 0.0), 1.0), 4)


def compute_recipe_taste_score(
    recipe: Recipe,
    ratings: list[MealRating],
    food_pref: FoodPreference | None,
) -> tuple[float, dict]:
    """
    Compute complete Taste Utility T in [0.0, 1.0] for a recipe.
    Unknown preferences default to neutral 0.50 (never assumed high satisfaction).
    """
    learned = compute_learned_recipe_rating_score(ratings)
    base_rating_score = learned if learned is not None else 0.50

    fav_ids = set(food_pref.favourite_ingredient_ids_json or []) if food_pref else set()
    disliked_ids = set(food_pref.disliked_ingredient_ids_json or []) if food_pref else set()
    pref_cuisines = set(food_pref.preferred_cuisines_json or []) if food_pref else set()
    pref_cats = set(food_pref.preferred_categories_json or []) if food_pref else set()
    pref_spice = food_pref.spice_level if food_pref else "medium"

    recipe_ing_ids = {ri.ingredient_id for ri in (recipe.ingredients or [])}
    fav_hits = len(recipe_ing_ids & fav_ids)
    dislike_hits = len(recipe_ing_ids & disliked_ids)

    # Ingredient affinity adjustment around neutral 0.50
    ing_delta = min(fav_hits * 0.09, 0.25) - min(dislike_hits * 0.25, 0.50)

    # Cuisine & category preference bonus (neutral if user selected none)
    cuisine_delta = 0.0
    if pref_cuisines:
        cuisine_delta = 0.08 if recipe.cuisine in pref_cuisines else -0.04

    cat_delta = 0.0
    if pref_cats:
        cat_delta = 0.06 if recipe.meal_category in pref_cats else 0.0

    # Spice alignment
    spice_delta = 0.03 if recipe.spice_level == pref_spice else (-0.04 if (pref_spice == "mild" and recipe.spice_level == "spicy") else 0.0)

    # Explicit recipe favourite toggle
    fav_recipe_bonus = 0.12 if recipe.is_favourite else 0.0

    # Blend learned explicit rating (60% weight when rated) with contextual preferences (40%)
    contextual = min(max(0.50 + ing_delta + cuisine_delta + cat_delta + spice_delta + fav_recipe_bonus, 0.0), 1.0)
    if learned is not None:
        final_score = 0.65 * base_rating_score + 0.35 * contextual
    else:
        # When unrated, stay near neutral 0.50 modulated gently by fav/disliked ingredients & cuisine
        final_score = contextual

    final_score = round(min(max(final_score, 0.0), 1.0), 4)
    breakdown = {
        "learned_rating_score": learned,
        "fav_ingredient_hits": fav_hits,
        "disliked_ingredient_hits": dislike_hits,
        "cuisine_match": recipe.cuisine in pref_cuisines if pref_cuisines else None,
        "final_taste_score": final_score,
    }
    return final_score, breakdown


def get_user_taste_map(db: Session, user_id: int, recipes: list[Recipe]) -> dict[int, tuple[float, dict]]:
    """Precompute taste score and breakdown for all recipes for a given user."""
    food_pref = db.query(FoodPreference).filter(FoodPreference.user_id == user_id).first()
    all_ratings = db.query(MealRating).filter(MealRating.user_id == user_id).all()
    ratings_by_recipe: dict[int, list[MealRating]] = {}
    for r in all_ratings:
        ratings_by_recipe.setdefault(r.recipe_id, []).append(r)

    result: dict[int, tuple[float, dict]] = {}
    for recipe in recipes:
        result[recipe.id] = compute_recipe_taste_score(
            recipe=recipe,
            ratings=ratings_by_recipe.get(recipe.id, []),
            food_pref=food_pref,
        )
    return result
