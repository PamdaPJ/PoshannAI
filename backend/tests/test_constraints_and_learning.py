"""Tests for hard allergy/dietary constraints, preference learning from ratings, and pantry expiry."""
from datetime import datetime, timedelta, timezone
from app.models import Allergy, Ingredient, MealRating, PantryInventory, Recipe, UserProfile
from app.services.optimizer import filter_eligible_recipes, get_usable_pantry_map, optimize_daily_plan
from app.services.preferences import compute_learned_recipe_rating_score, get_user_taste_map


def test_allergy_and_dietary_hard_filtering(test_db_session):
    db, _, _ = test_db_session
    user = db.query(UserProfile).first()

    # Switch to vegan + peanut allergy + dairy allergy
    user.dietary_restriction.dietary_pattern = "vegan"
    db.add(Allergy(user_id=user.id, allergen_name="peanut", is_custom=False))
    db.add(Allergy(user_id=user.id, allergen_name="dairy", is_custom=False))
    db.commit()
    db.refresh(user)

    res = optimize_daily_plan(db, user)
    for item in res["chosen"]:
        rec = item["recipe"]
        assert "vegan" in (rec.dietary_tags_json or [])
        allergens = {a.lower() for a in (rec.allergens_json or [])}
        assert "peanut" not in allergens
        assert "dairy" not in allergens

    # Jain-friendly enforcement: zero onion/garlic/potato recipes
    user.dietary_restriction.dietary_pattern = "jain_friendly"
    db.commit()
    db.refresh(user)
    all_recipes = db.query(Recipe).all()
    jain_recipes, _ = filter_eligible_recipes(all_recipes, user)
    assert len(jain_recipes) >= 6
    for rec in jain_recipes:
        assert rec.is_jain_friendly is True
        ing_names = {ri.ingredient.name.lower() for ri in rec.ingredients}
        assert "onion" not in ing_names
        assert "garlic" not in ing_names
        assert "potato" not in ing_names


def test_taste_preference_learning_from_ratings(test_db_session):
    db, _, _ = test_db_session
    user = db.query(UserProfile).first()

    # Clear existing ratings for deterministic check
    db.query(MealRating).filter(MealRating.user_id == user.id).delete()
    db.commit()

    upma = db.query(Recipe).filter(Recipe.name == "Vegetable Rava Upma").first()
    poha = db.query(Recipe).filter(Recipe.name == "Kanda Poha with Peanuts").first()

    # Before rating: neutral baseline
    t_before = get_user_taste_map(db, user.id, [upma, poha])
    upma_before = t_before[upma.id][0]

    # Add 5-star rating for Upma and 1-star rating for Poha
    db.add(MealRating(user_id=user.id, recipe_id=upma.id, rating=5, feedback="Loved it", was_consumed=True))
    db.add(MealRating(user_id=user.id, recipe_id=poha.id, rating=1, feedback="Too dry", was_consumed=True))
    db.commit()

    t_after = get_user_taste_map(db, user.id, [upma, poha])
    assert t_after[upma.id][0] > upma_before
    assert t_after[upma.id][0] > t_after[poha.id][0]

    # Verify recency weighting gives newer ratings higher influence
    now = datetime.now(timezone.utc)
    old_rating = MealRating(user_id=user.id, recipe_id=upma.id, rating=1, was_consumed=True, rated_at=now - timedelta(days=90))
    new_rating = MealRating(user_id=user.id, recipe_id=upma.id, rating=5, was_consumed=True, rated_at=now)
    wma = compute_learned_recipe_rating_score([old_rating, new_rating], now=now)
    assert wma is not None and wma > 0.85


def test_expired_pantry_items_excluded(test_db_session):
    db, _, _ = test_db_session
    user = db.query(UserProfile).first()
    spinach = db.query(Ingredient).filter(Ingredient.name == "Spinach (Palak)").first()
    yesterday = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()

    db.add(
        PantryInventory(
            user_id=user.id,
            ingredient_id=spinach.id,
            quantity=300.0,
            unit="g",
            quantity_grams=300.0,
            expiry_date=yesterday,
        )
    )
    db.commit()

    usable = get_usable_pantry_map(db, user.id)
    assert spinach.id not in usable
