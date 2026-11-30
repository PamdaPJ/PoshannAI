"""Nutritional calculations, Mifflin-St Jeor target estimation, and safety guardrails."""
from datetime import datetime, timezone
import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from app.config import MEDICAL_SAFETY_DISCLAIMER, settings
from app.models import Ingredient, Recipe, RecipeIngredient, RecipeNutrition, UserProfile

ACTIVITY_MULTIPLIERS = {
    "sedentary": 1.2,
    "light": 1.375,
    "moderate": 1.55,
    "active": 1.725,
    "very_active": 1.9,
}

OBJECTIVE_CALORIE_DELTA = {
    "maintain": 0.0,
    "weight_loss": -450.0,
    "weight_gain": 350.0,
    "general_healthy": 0.0,
}


def compute_safety_warnings(age: int, sex: str | None, calories: float, dietary_objective: str) -> list[str]:
    """Generate explicit nutritional safety warnings when targets or demographics require caution."""
    warnings: list[str] = []
    if age < 18:
        warnings.append(
            "User is under 18 years old. Automated adult calorie equations (Mifflin-St Jeor) do not "
            "account for adolescent growth requirements. Consult a pediatrician or registered dietitian."
        )
    if age >= 70:
        warnings.append(
            "Older adults may have specific protein and micronutrient requirements; confirm targets with a clinician."
        )

    min_floor = (
        settings.min_safe_calories_male
        if sex == "male"
        else settings.min_safe_calories_female
        if sex == "female"
        else settings.min_safe_calories_general
    )
    if calories < min_floor:
        warnings.append(
            f"Calorie target ({calories:.0f} kcal) is below the general minimum threshold ({min_floor} kcal/day). "
            "Very low-calorie diets can cause nutrient deficiencies and should only be followed under medical supervision."
        )
    if dietary_objective == "weight_loss" and calories < min_floor + 100:
        warnings.append(
            "Avoid aggressive calorie deficits. Moderate sustainable deficits (300-500 kcal below maintenance) are safer."
        )
    if calories > settings.max_safe_calories:
        warnings.append(
            f"Calorie target ({calories:.0f} kcal) is very high; verify activity level and medical suitability."
        )
    return warnings


def estimate_nutrition_targets(
    age: int,
    sex: str | None,
    height_cm: float,
    weight_kg: float,
    activity_level: str,
    dietary_objective: str,
) -> dict:
    """
    Estimate daily energy and macronutrient targets using the Mifflin-St Jeor equation.
    Applies safe lower calorie bounds for adults and returns explicit safety warnings.
    """
    # Mifflin-St Jeor BMR: 10*W + 6.25*H - 5*A + s (s = +5 male, -161 female, -78 neutral)
    s_offset = 5.0 if sex == "male" else -161.0 if sex == "female" else -78.0
    bmr = (10.0 * weight_kg) + (6.25 * height_cm) - (5.0 * age) + s_offset
    multiplier = ACTIVITY_MULTIPLIERS.get(activity_level, 1.55)
    tdee = bmr * multiplier

    raw_target = tdee + OBJECTIVE_CALORIE_DELTA.get(dietary_objective, 0.0)
    min_floor = (
        settings.min_safe_calories_male
        if sex == "male"
        else settings.min_safe_calories_female
        if sex == "female"
        else settings.min_safe_calories_general
    )
    safe_calories = float(round(max(raw_target, float(min_floor)), -1))

    # Balanced macro distribution tuned for Indian dietary patterns
    if dietary_objective == "weight_loss":
        protein_g = round(max(1.25 * weight_kg, (0.22 * safe_calories) / 4.0), 1)
        fat_g = round((0.26 * safe_calories) / 9.0, 1)
    elif dietary_objective == "weight_gain":
        protein_g = round(max(1.35 * weight_kg, (0.20 * safe_calories) / 4.0), 1)
        fat_g = round((0.27 * safe_calories) / 9.0, 1)
    else:
        protein_g = round(max(1.0 * weight_kg, (0.18 * safe_calories) / 4.0), 1)
        fat_g = round((0.26 * safe_calories) / 9.0, 1)

    remaining_cals = max(safe_calories - (protein_g * 4.0) - (fat_g * 9.0), 0.25 * safe_calories)
    carbs_g = round(remaining_cals / 4.0, 1)
    fibre_g = round(max(22.0, (safe_calories / 1000.0) * 14.0), 1)

    warnings = compute_safety_warnings(age, sex, safe_calories, dietary_objective)
    if raw_target < min_floor:
        warnings.append(
            f"Estimated deficit target ({raw_target:.0f} kcal) was raised to the {min_floor} kcal safety floor."
        )

    return {
        "bmr": round(bmr, 1),
        "tdee": round(tdee, 1),
        "calories": safe_calories,
        "protein_g": protein_g,
        "carbs_g": carbs_g,
        "fat_g": fat_g,
        "fibre_g": fibre_g,
        "estimation_method": "mifflin_st_jeor",
        "warnings": warnings,
        "disclaimer": MEDICAL_SAFETY_DISCLAIMER,
    }


def calculate_ingredient_contribution(ingredient: Ingredient, quantity_grams: float) -> dict:
    """Calculate nutritional values and estimated cost for a specific ingredient mass in grams."""
    factor = float(quantity_grams) / 100.0
    price_per_100g = ingredient.price.price_per_100g_inr if ingredient.price else 10.0
    return {
        "calories": round(ingredient.calories_per_100g * factor, 2),
        "protein_g": round(ingredient.protein_per_100g * factor, 2),
        "carbs_g": round(ingredient.carbs_per_100g * factor, 2),
        "fat_g": round(ingredient.fat_per_100g * factor, 2),
        "fibre_g": round((ingredient.fibre_per_100g or 0.0) * factor, 2),
        "cost_inr": round(price_per_100g * factor, 2),
    }


def recalculate_recipe_nutrition(db: Session, recipe: Recipe) -> RecipeNutrition:
    """
    Compute recipe nutrition and cost strictly from its RecipeIngredient rows using NumPy.
    Accounts for recipe servings and aggregates ingredient verification status & allergens/dietary tags.
    """
    links: list[RecipeIngredient] = (
        db.query(RecipeIngredient).filter(RecipeIngredient.recipe_id == recipe.id).all()
    )

    if not links:
        totals = np.zeros(6, dtype=float)
        statuses = ["estimated"]
        allergens: set[str] = set()
        diet_classes = {"vegan"}
        jain_ok = True
    else:
        matrix = []
        statuses = []
        allergens = set()
        diet_classes = set()
        jain_ok = True
        for link in links:
            ing = link.ingredient
            if ing is None:
                continue
            factor = float(link.quantity_grams) / 100.0
            price_100g = ing.price.price_per_100g_inr if ing.price else 10.0
            matrix.append([
                ing.calories_per_100g * factor,
                ing.protein_per_100g * factor,
                ing.carbs_per_100g * factor,
                ing.fat_per_100g * factor,
                (ing.fibre_per_100g or 0.0) * factor,
                price_100g * factor,
            ])
            statuses.append(ing.verification_status)
            for a in (ing.allergens_json or []):
                allergens.add(a.lower().strip())
            diet_classes.add(ing.dietary_class)
            if not ing.is_jain_friendly:
                jain_ok = False

        totals = np.sum(np.array(matrix, dtype=float), axis=0) if matrix else np.zeros(6, dtype=float)

    servings = max(float(recipe.servings or 1.0), 0.1)
    # Nutrients come from raw ingredient quantities; divided by recipe.servings for per-serving values.
    # cooking_yield_factor reflects cooked weight ratio (retained in recipe metadata for portion/yield clarity).
    per_serving = totals / servings

    if all(s in ("ifct_verified", "usda_verified") for s in statuses):
        ver_status = "ifct_verified"
    elif any(s in ("ifct_verified", "usda_verified") for s in statuses):
        ver_status = "partially_estimated"
    else:
        ver_status = "estimated"

    # Derive strict dietary classification from constituent ingredients
    tags: list[str] = []
    if "non_vegetarian" in diet_classes:
        tags = ["non_vegetarian"]
    elif "eggetarian" in diet_classes:
        tags = ["eggetarian", "non_vegetarian"]
    elif "vegetarian" in diet_classes:
        tags = ["vegetarian", "eggetarian", "non_vegetarian"]
    else:
        tags = ["vegan", "vegetarian", "eggetarian", "non_vegetarian"]

    if jain_ok and "non_vegetarian" not in diet_classes and "eggetarian" not in diet_classes:
        tags.append("jain_friendly")
        recipe.is_jain_friendly = True
    else:
        recipe.is_jain_friendly = False

    recipe.allergens_json = sorted(allergens)
    recipe.dietary_tags_json = tags

    rn = recipe.nutrition
    if rn is None:
        rn = RecipeNutrition(recipe_id=recipe.id)
        db.add(rn)

    rn.calories_per_serving = round(float(per_serving[0]), 1)
    rn.protein_per_serving = round(float(per_serving[1]), 1)
    rn.carbs_per_serving = round(float(per_serving[2]), 1)
    rn.fat_per_serving = round(float(per_serving[3]), 1)
    rn.fibre_per_serving = round(float(per_serving[4]), 1)
    rn.estimated_cost_per_serving_inr = round(float(per_serving[5]), 2)
    rn.verification_status = ver_status
    rn.calculated_at = datetime.now(timezone.utc)
    db.flush()
    return rn


def recalculate_all_recipes(db: Session) -> int:
    """Recalculate nutritional composition and costs for every recipe in the database."""
    recipes = db.query(Recipe).all()
    for recipe in recipes:
        recalculate_recipe_nutrition(db, recipe)
    db.commit()
    return len(recipes)


def scale_recipe_nutrition(recipe: Recipe, servings: float) -> dict:
    """Scale a recipe's per-serving nutrition and cost by a serving multiplier."""
    rn = recipe.nutrition
    if rn is None:
        return {
            "calories": 0.0,
            "protein_g": 0.0,
            "carbs_g": 0.0,
            "fat_g": 0.0,
            "fibre_g": 0.0,
            "cost_inr": 0.0,
        }
    mult = float(servings)
    return {
        "calories": round(rn.calories_per_serving * mult, 1),
        "protein_g": round(rn.protein_per_serving * mult, 1),
        "carbs_g": round(rn.carbs_per_serving * mult, 1),
        "fat_g": round(rn.fat_per_serving * mult, 1),
        "fibre_g": round(rn.fibre_per_serving * mult, 1),
        "cost_inr": round(rn.estimated_cost_per_serving_inr * mult, 2),
    }


def aggregate_meals_dataframe(meals: list[dict]) -> dict:
    """Use Pandas to compute exact daily or weekly nutritional and cost aggregates."""
    if not meals:
        return {
            "total_calories": 0.0,
            "total_protein_g": 0.0,
            "total_carbs_g": 0.0,
            "total_fat_g": 0.0,
            "total_fibre_g": 0.0,
            "total_cost_inr": 0.0,
        }
    df = pd.DataFrame(meals)
    return {
        "total_calories": round(float(df["calories"].sum()), 1),
        "total_protein_g": round(float(df["protein_g"].sum()), 1),
        "total_carbs_g": round(float(df["carbs_g"].sum()), 1),
        "total_fat_g": round(float(df["fat_g"].sum()), 1),
        "total_fibre_g": round(float(df["fibre_g"].sum()), 1),
        "total_cost_inr": round(float(df["cost_inr"].sum()), 2),
    }


def get_profile_safety_warnings(user: UserProfile) -> list[str]:
    if not user.nutrition_target:
        return []
    return compute_safety_warnings(
        age=user.age,
        sex=user.sex,
        calories=user.nutrition_target.calories,
        dietary_objective=user.dietary_objective,
    )
