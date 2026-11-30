"""Normalized relational SQLAlchemy models for PoshannAI."""
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class UserProfile(Base):
    __tablename__ = "user_profiles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False, default="Aarav Sharma")
    age = Column(Integer, nullable=False, default=28)
    sex = Column(String(20), nullable=True, default="male")
    height_cm = Column(Float, nullable=False, default=174.0)
    weight_kg = Column(Float, nullable=False, default=72.0)
    activity_level = Column(String(32), nullable=False, default="moderate")
    dietary_objective = Column(String(32), nullable=False, default="general_healthy")
    daily_budget_inr = Column(Float, nullable=False, default=320.0)
    weekly_budget_inr = Column(Float, nullable=False, default=2100.0)
    spending_preference = Column(String(24), nullable=False, default="balanced")
    max_prep_time_mins = Column(Integer, nullable=False, default=45)
    currency = Column(String(8), nullable=False, default="INR")
    theme = Column(String(12), nullable=False, default="light")
    is_demo = Column(Boolean, nullable=False, default=True)
    onboarded = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    nutrition_target = relationship(
        "NutritionTarget", back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    dietary_restriction = relationship(
        "DietaryRestriction", back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    allergies = relationship("Allergy", back_populates="user", cascade="all, delete-orphan")
    food_preference = relationship(
        "FoodPreference", back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    utility_weights = relationship(
        "UtilityWeight", back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    meal_slots = relationship(
        "MealSlot", back_populates="user", cascade="all, delete-orphan", order_by="MealSlot.slot_order"
    )
    meal_plans = relationship("MealPlan", back_populates="user", cascade="all, delete-orphan")
    consumed_meals = relationship("ConsumedMeal", back_populates="user", cascade="all, delete-orphan")
    ratings = relationship("MealRating", back_populates="user", cascade="all, delete-orphan")
    pantry_items = relationship("PantryInventory", back_populates="user", cascade="all, delete-orphan")
    shopping_lists = relationship("ShoppingList", back_populates="user", cascade="all, delete-orphan")
    history_events = relationship("MealHistory", back_populates="user", cascade="all, delete-orphan")


class NutritionTarget(Base):
    __tablename__ = "nutrition_targets"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("user_profiles.id", ondelete="CASCADE"), nullable=False, unique=True)
    calories = Column(Float, nullable=False, default=2200.0)
    protein_g = Column(Float, nullable=False, default=85.0)
    carbs_g = Column(Float, nullable=False, default=275.0)
    fat_g = Column(Float, nullable=False, default=70.0)
    fibre_g = Column(Float, nullable=True, default=32.0)
    calorie_tolerance_pct = Column(Float, nullable=False, default=12.0)
    protein_tolerance_pct = Column(Float, nullable=False, default=18.0)
    carbs_tolerance_pct = Column(Float, nullable=False, default=22.0)
    fat_tolerance_pct = Column(Float, nullable=False, default=22.0)
    fibre_tolerance_pct = Column(Float, nullable=False, default=30.0)
    estimation_method = Column(String(32), nullable=False, default="mifflin_st_jeor")
    safety_acknowledged = Column(Boolean, nullable=False, default=True)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    user = relationship("UserProfile", back_populates="nutrition_target")


class DietaryRestriction(Base):
    __tablename__ = "dietary_restrictions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("user_profiles.id", ondelete="CASCADE"), nullable=False, unique=True)
    dietary_pattern = Column(String(32), nullable=False, default="vegetarian")
    custom_exclusions_json = Column(JSON, nullable=False, default=list)
    relaxed_budget = Column(Boolean, nullable=False, default=False)

    user = relationship("UserProfile", back_populates="dietary_restriction")


class Allergy(Base):
    __tablename__ = "allergies"
    __table_args__ = (
        UniqueConstraint("user_id", "allergen_name", name="uq_user_allergen"),
        Index("ix_allergies_user_id", "user_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("user_profiles.id", ondelete="CASCADE"), nullable=False)
    allergen_name = Column(String(64), nullable=False)
    is_custom = Column(Boolean, nullable=False, default=False)

    user = relationship("UserProfile", back_populates="allergies")


class FoodPreference(Base):
    __tablename__ = "food_preferences"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("user_profiles.id", ondelete="CASCADE"), nullable=False, unique=True)
    favourite_ingredient_ids_json = Column(JSON, nullable=False, default=list)
    disliked_ingredient_ids_json = Column(JSON, nullable=False, default=list)
    preferred_cuisines_json = Column(JSON, nullable=False, default=list)
    preferred_categories_json = Column(JSON, nullable=False, default=list)
    spice_level = Column(String(16), nullable=False, default="medium")
    prep_preference = Column(String(24), nullable=False, default="balanced")

    user = relationship("UserProfile", back_populates="food_preference")


class UtilityWeight(Base):
    __tablename__ = "utility_weights"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("user_profiles.id", ondelete="CASCADE"), nullable=False, unique=True)
    w_nutrition = Column(Float, nullable=False, default=0.45)
    w_budget = Column(Float, nullable=False, default=0.20)
    w_taste = Column(Float, nullable=False, default=0.20)
    w_variety = Column(Float, nullable=False, default=0.10)
    w_practicality = Column(Float, nullable=False, default=0.05)

    user = relationship("UserProfile", back_populates="utility_weights")


class MealSlot(Base):
    __tablename__ = "meal_slots"
    __table_args__ = (
        UniqueConstraint("user_id", "slot_key", name="uq_user_slot_key"),
        Index("ix_meal_slots_user_id", "user_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("user_profiles.id", ondelete="CASCADE"), nullable=False)
    slot_key = Column(String(32), nullable=False)
    display_name = Column(String(64), nullable=False)
    slot_order = Column(Integer, nullable=False)
    target_calorie_share = Column(Float, nullable=False, default=0.25)
    is_enabled = Column(Boolean, nullable=False, default=True)

    user = relationship("UserProfile", back_populates="meal_slots")


class Ingredient(Base):
    __tablename__ = "ingredients"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False, unique=True, index=True)
    category = Column(String(64), nullable=False, index=True)
    calories_per_100g = Column(Float, nullable=False)
    protein_per_100g = Column(Float, nullable=False)
    carbs_per_100g = Column(Float, nullable=False)
    fat_per_100g = Column(Float, nullable=False)
    fibre_per_100g = Column(Float, nullable=True, default=0.0)
    allergens_json = Column(JSON, nullable=False, default=list)
    dietary_class = Column(String(24), nullable=False, default="vegan")
    is_jain_friendly = Column(Boolean, nullable=False, default=True)
    data_source = Column(String(120), nullable=False, default="IFCT 2017")
    verification_status = Column(String(24), nullable=False, default="ifct_verified")
    default_unit = Column(String(16), nullable=False, default="g")
    grams_per_unit = Column(Float, nullable=False, default=1.0)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    price = relationship("IngredientPrice", back_populates="ingredient", uselist=False, cascade="all, delete-orphan")
    recipe_links = relationship("RecipeIngredient", back_populates="ingredient", cascade="all, delete-orphan")
    pantry_entries = relationship("PantryInventory", back_populates="ingredient", cascade="all, delete-orphan")


class IngredientPrice(Base):
    __tablename__ = "ingredient_prices"

    id = Column(Integer, primary_key=True, index=True)
    ingredient_id = Column(Integer, ForeignKey("ingredients.id", ondelete="CASCADE"), nullable=False, unique=True)
    price_per_100g_inr = Column(Float, nullable=False)
    market_note = Column(String(120), nullable=False, default="Estimated Indian retail price")
    is_estimated = Column(Boolean, nullable=False, default=True)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    ingredient = relationship("Ingredient", back_populates="price")


class Recipe(Base):
    __tablename__ = "recipes"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(140), nullable=False, unique=True, index=True)
    description = Column(Text, nullable=False)
    meal_category = Column(String(32), nullable=False, index=True)
    eligible_slots_json = Column(JSON, nullable=False, default=list)
    cuisine = Column(String(48), nullable=False, index=True)
    servings = Column(Float, nullable=False, default=1.0)
    serving_label = Column(String(64), nullable=False, default="1 serving")
    cooking_yield_factor = Column(Float, nullable=False, default=1.0)
    prep_time_mins = Column(Integer, nullable=False, default=10)
    cook_time_mins = Column(Integer, nullable=False, default=15)
    difficulty = Column(String(16), nullable=False, default="easy")
    spice_level = Column(String(16), nullable=False, default="medium")
    equipment_json = Column(JSON, nullable=False, default=list)
    allergens_json = Column(JSON, nullable=False, default=list)
    dietary_tags_json = Column(JSON, nullable=False, default=list)
    is_jain_friendly = Column(Boolean, nullable=False, default=False)
    primary_ingredient = Column(String(64), nullable=False, index=True)
    food_group = Column(String(64), nullable=False, index=True)
    instructions_json = Column(JSON, nullable=False, default=list)
    image_key = Column(String(64), nullable=False, default="thali")
    is_custom = Column(Boolean, nullable=False, default=False)
    is_favourite = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    ingredients = relationship("RecipeIngredient", back_populates="recipe", cascade="all, delete-orphan")
    nutrition = relationship("RecipeNutrition", back_populates="recipe", uselist=False, cascade="all, delete-orphan")
    ratings = relationship("MealRating", back_populates="recipe", cascade="all, delete-orphan")


class RecipeIngredient(Base):
    __tablename__ = "recipe_ingredients"
    __table_args__ = (
        Index("ix_recipe_ingredients_recipe_id", "recipe_id"),
        Index("ix_recipe_ingredients_ingredient_id", "ingredient_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    recipe_id = Column(Integer, ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False)
    ingredient_id = Column(Integer, ForeignKey("ingredients.id", ondelete="CASCADE"), nullable=False)
    quantity_grams = Column(Float, nullable=False)
    display_quantity = Column(String(64), nullable=False)
    is_optional = Column(Boolean, nullable=False, default=False)

    recipe = relationship("Recipe", back_populates="ingredients")
    ingredient = relationship("Ingredient", back_populates="recipe_links")


class RecipeNutrition(Base):
    __tablename__ = "recipe_nutrition"

    id = Column(Integer, primary_key=True, index=True)
    recipe_id = Column(Integer, ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False, unique=True)
    calories_per_serving = Column(Float, nullable=False, default=0.0)
    protein_per_serving = Column(Float, nullable=False, default=0.0)
    carbs_per_serving = Column(Float, nullable=False, default=0.0)
    fat_per_serving = Column(Float, nullable=False, default=0.0)
    fibre_per_serving = Column(Float, nullable=False, default=0.0)
    estimated_cost_per_serving_inr = Column(Float, nullable=False, default=0.0)
    verification_status = Column(String(32), nullable=False, default="ifct_verified")
    calculated_at = Column(DateTime, nullable=False, default=utcnow)

    recipe = relationship("Recipe", back_populates="nutrition")


class MealPlan(Base):
    __tablename__ = "meal_plans"
    __table_args__ = (Index("ix_meal_plans_user_type_date", "user_id", "plan_type", "plan_date"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("user_profiles.id", ondelete="CASCADE"), nullable=False)
    plan_type = Column(String(16), nullable=False)  # daily | weekly
    plan_date = Column(String(16), nullable=False)
    title = Column(String(140), nullable=False)
    total_calories = Column(Float, nullable=False, default=0.0)
    total_protein_g = Column(Float, nullable=False, default=0.0)
    total_carbs_g = Column(Float, nullable=False, default=0.0)
    total_fat_g = Column(Float, nullable=False, default=0.0)
    total_fibre_g = Column(Float, nullable=False, default=0.0)
    total_cost_inr = Column(Float, nullable=False, default=0.0)
    utility_score = Column(Float, nullable=False, default=0.0)
    nutrition_score = Column(Float, nullable=False, default=0.0)
    budget_score = Column(Float, nullable=False, default=0.0)
    taste_score = Column(Float, nullable=False, default=0.0)
    variety_score = Column(Float, nullable=False, default=0.0)
    practicality_score = Column(Float, nullable=False, default=0.0)
    explanation_json = Column(JSON, nullable=False, default=dict)
    status = Column(String(16), nullable=False, default="active")
    created_at = Column(DateTime, nullable=False, default=utcnow)

    user = relationship("UserProfile", back_populates="meal_plans")
    meals = relationship("PlannedMeal", back_populates="plan", cascade="all, delete-orphan", order_by="PlannedMeal.day_index, PlannedMeal.id")


class PlannedMeal(Base):
    __tablename__ = "planned_meals"
    __table_args__ = (Index("ix_planned_meals_plan_day", "plan_id", "day_index"),)

    id = Column(Integer, primary_key=True, index=True)
    plan_id = Column(Integer, ForeignKey("meal_plans.id", ondelete="CASCADE"), nullable=False)
    day_index = Column(Integer, nullable=False, default=0)
    day_name = Column(String(16), nullable=False, default="Today")
    slot_id = Column(Integer, ForeignKey("meal_slots.id", ondelete="SET NULL"), nullable=True)
    slot_key = Column(String(32), nullable=False)
    slot_name = Column(String(64), nullable=False)
    recipe_id = Column(Integer, ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False)
    servings = Column(Float, nullable=False, default=1.0)
    is_locked = Column(Boolean, nullable=False, default=False)
    calories = Column(Float, nullable=False, default=0.0)
    protein_g = Column(Float, nullable=False, default=0.0)
    carbs_g = Column(Float, nullable=False, default=0.0)
    fat_g = Column(Float, nullable=False, default=0.0)
    fibre_g = Column(Float, nullable=False, default=0.0)
    cost_inr = Column(Float, nullable=False, default=0.0)
    prep_time_mins = Column(Integer, nullable=False, default=15)

    plan = relationship("MealPlan", back_populates="meals")
    recipe = relationship("Recipe")


class ConsumedMeal(Base):
    __tablename__ = "consumed_meals"
    __table_args__ = (Index("ix_consumed_meals_user_date", "user_id", "consumed_date"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("user_profiles.id", ondelete="CASCADE"), nullable=False)
    planned_meal_id = Column(Integer, ForeignKey("planned_meals.id", ondelete="SET NULL"), nullable=True)
    recipe_id = Column(Integer, ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False)
    consumed_date = Column(String(16), nullable=False)
    slot_name = Column(String(64), nullable=False)
    servings = Column(Float, nullable=False, default=1.0)
    calories = Column(Float, nullable=False, default=0.0)
    protein_g = Column(Float, nullable=False, default=0.0)
    carbs_g = Column(Float, nullable=False, default=0.0)
    fat_g = Column(Float, nullable=False, default=0.0)
    fibre_g = Column(Float, nullable=False, default=0.0)
    cost_inr = Column(Float, nullable=False, default=0.0)
    notes = Column(String(240), nullable=True)
    logged_at = Column(DateTime, nullable=False, default=utcnow)

    user = relationship("UserProfile", back_populates="consumed_meals")
    recipe = relationship("Recipe")


class MealRating(Base):
    __tablename__ = "meal_ratings"
    __table_args__ = (
        CheckConstraint("rating >= 1 AND rating <= 5", name="ck_rating_range"),
        Index("ix_meal_ratings_user_recipe", "user_id", "recipe_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("user_profiles.id", ondelete="CASCADE"), nullable=False)
    recipe_id = Column(Integer, ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False)
    rating = Column(Integer, nullable=False)
    feedback = Column(String(300), nullable=True)
    was_consumed = Column(Boolean, nullable=False, default=True)
    rated_at = Column(DateTime, nullable=False, default=utcnow)

    user = relationship("UserProfile", back_populates="ratings")
    recipe = relationship("Recipe", back_populates="ratings")


class PantryInventory(Base):
    __tablename__ = "pantry_inventory"
    __table_args__ = (Index("ix_pantry_user_ingredient", "user_id", "ingredient_id"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("user_profiles.id", ondelete="CASCADE"), nullable=False)
    ingredient_id = Column(Integer, ForeignKey("ingredients.id", ondelete="CASCADE"), nullable=False)
    quantity = Column(Float, nullable=False, default=0.0)
    unit = Column(String(16), nullable=False, default="g")
    quantity_grams = Column(Float, nullable=False, default=0.0)
    expiry_date = Column(String(16), nullable=True)
    estimated_price_inr = Column(Float, nullable=True)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    user = relationship("UserProfile", back_populates="pantry_items")
    ingredient = relationship("Ingredient", back_populates="pantry_entries")


class ShoppingList(Base):
    __tablename__ = "shopping_lists"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("user_profiles.id", ondelete="CASCADE"), nullable=False)
    plan_id = Column(Integer, ForeignKey("meal_plans.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(140), nullable=False)
    scope = Column(String(16), nullable=False, default="weekly")
    created_at = Column(DateTime, nullable=False, default=utcnow)

    user = relationship("UserProfile", back_populates="shopping_lists")
    items = relationship("ShoppingListItem", back_populates="shopping_list", cascade="all, delete-orphan")


class ShoppingListItem(Base):
    __tablename__ = "shopping_list_items"

    id = Column(Integer, primary_key=True, index=True)
    shopping_list_id = Column(Integer, ForeignKey("shopping_lists.id", ondelete="CASCADE"), nullable=False)
    ingredient_id = Column(Integer, ForeignKey("ingredients.id", ondelete="SET NULL"), nullable=True)
    ingredient_name = Column(String(120), nullable=False)
    category = Column(String(64), nullable=False, default="Other")
    required_grams = Column(Float, nullable=False, default=0.0)
    pantry_grams = Column(Float, nullable=False, default=0.0)
    to_buy_grams = Column(Float, nullable=False, default=0.0)
    estimated_cost_inr = Column(Float, nullable=False, default=0.0)
    is_purchased = Column(Boolean, nullable=False, default=False)
    is_manual = Column(Boolean, nullable=False, default=False)

    shopping_list = relationship("ShoppingList", back_populates="items")


class MealHistory(Base):
    __tablename__ = "meal_history"
    __table_args__ = (Index("ix_meal_history_user_created", "user_id", "created_at"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("user_profiles.id", ondelete="CASCADE"), nullable=False)
    event_type = Column(String(32), nullable=False)
    plan_id = Column(Integer, ForeignKey("meal_plans.id", ondelete="SET NULL"), nullable=True)
    recipe_id = Column(Integer, ForeignKey("recipes.id", ondelete="SET NULL"), nullable=True)
    summary = Column(String(240), nullable=False)
    details_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    user = relationship("UserProfile", back_populates="history_events")
