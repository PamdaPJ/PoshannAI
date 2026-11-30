"""Pydantic v2 request and response schemas for PoshannAI."""
from datetime import datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator


class ORMBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- Profile, Targets & Preferences ---

class NutritionTargetSchema(ORMBase):
    calories: float = Field(..., ge=600, le=6000)
    protein_g: float = Field(..., ge=10, le=400)
    carbs_g: float = Field(..., ge=20, le=800)
    fat_g: float = Field(..., ge=10, le=250)
    fibre_g: Optional[float] = Field(30.0, ge=0, le=120)
    calorie_tolerance_pct: float = Field(12.0, ge=2, le=50)
    protein_tolerance_pct: float = Field(18.0, ge=2, le=60)
    carbs_tolerance_pct: float = Field(22.0, ge=2, le=60)
    fat_tolerance_pct: float = Field(22.0, ge=2, le=60)
    fibre_tolerance_pct: float = Field(30.0, ge=5, le=80)
    estimation_method: str = "mifflin_st_jeor"
    safety_acknowledged: bool = True


class EstimateTargetsRequest(BaseModel):
    age: int = Field(..., ge=5, le=110)
    sex: Optional[Literal["male", "female", "other", "prefer_not_to_say"]] = "male"
    height_cm: float = Field(..., ge=90, le=240)
    weight_kg: float = Field(..., ge=20, le=250)
    activity_level: Literal["sedentary", "light", "moderate", "active", "very_active"] = "moderate"
    dietary_objective: Literal["maintain", "weight_loss", "weight_gain", "general_healthy"] = "general_healthy"


class EstimateTargetsResponse(BaseModel):
    bmr: float
    tdee: float
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    fibre_g: float
    estimation_method: str = "mifflin_st_jeor"
    warnings: list[str] = Field(default_factory=list)
    disclaimer: str


class DietaryRestrictionSchema(ORMBase):
    dietary_pattern: Literal["vegetarian", "vegan", "eggetarian", "non_vegetarian", "jain_friendly"] = "vegetarian"
    custom_exclusions_json: list[str] = Field(default_factory=list)
    relaxed_budget: bool = False


class AllergySchema(ORMBase):
    id: Optional[int] = None
    allergen_name: str
    is_custom: bool = False


class FoodPreferenceSchema(ORMBase):
    favourite_ingredient_ids_json: list[int] = Field(default_factory=list)
    disliked_ingredient_ids_json: list[int] = Field(default_factory=list)
    preferred_cuisines_json: list[str] = Field(default_factory=list)
    preferred_categories_json: list[str] = Field(default_factory=list)
    spice_level: Literal["mild", "medium", "spicy"] = "medium"
    prep_preference: Literal["quick", "balanced", "traditional"] = "balanced"


class UtilityWeightSchema(ORMBase):
    w_nutrition: float = Field(0.45, ge=0.0, le=1.0)
    w_budget: float = Field(0.20, ge=0.0, le=1.0)
    w_taste: float = Field(0.20, ge=0.0, le=1.0)
    w_variety: float = Field(0.10, ge=0.0, le=1.0)
    w_practicality: float = Field(0.05, ge=0.0, le=1.0)

    @model_validator(mode="after")
    def validate_sum(self):
        total = self.w_nutrition + self.w_budget + self.w_taste + self.w_variety + self.w_practicality
        if abs(total - 1.0) > 0.015:
            raise ValueError(f"Utility weights must sum to 1.0 (got {total:.3f})")
        return self


class MealSlotSchema(ORMBase):
    id: Optional[int] = None
    slot_key: str
    display_name: str
    slot_order: int
    target_calorie_share: float = Field(0.25, ge=0.05, le=0.6)
    is_enabled: bool = True


class MealSlotsUpdateRequest(BaseModel):
    slots: list[MealSlotSchema]

    @model_validator(mode="after")
    def validate_slots(self):
        enabled = [s for s in self.slots if s.is_enabled]
        if not (3 <= len(enabled) <= 6):
            raise ValueError("Between 3 and 6 meal slots must be enabled.")
        return self


class UserProfileSchema(ORMBase):
    id: int
    name: str
    age: int
    sex: Optional[str] = None
    height_cm: float
    weight_kg: float
    activity_level: str
    dietary_objective: str
    daily_budget_inr: float
    weekly_budget_inr: float
    spending_preference: str
    max_prep_time_mins: int
    currency: str
    theme: str
    is_demo: bool
    onboarded: bool
    nutrition_target: Optional[NutritionTargetSchema] = None
    dietary_restriction: Optional[DietaryRestrictionSchema] = None
    allergies: list[AllergySchema] = Field(default_factory=list)
    food_preference: Optional[FoodPreferenceSchema] = None
    utility_weights: Optional[UtilityWeightSchema] = None
    meal_slots: list[MealSlotSchema] = Field(default_factory=list)
    safety_warnings: list[str] = Field(default_factory=list)
    disclaimer: str = ""


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    age: Optional[int] = Field(None, ge=5, le=110)
    sex: Optional[str] = None
    height_cm: Optional[float] = Field(None, ge=90, le=240)
    weight_kg: Optional[float] = Field(None, ge=20, le=250)
    activity_level: Optional[Literal["sedentary", "light", "moderate", "active", "very_active"]] = None
    dietary_objective: Optional[Literal["maintain", "weight_loss", "weight_gain", "general_healthy"]] = None
    daily_budget_inr: Optional[float] = Field(None, ge=40, le=10000)
    weekly_budget_inr: Optional[float] = Field(None, ge=250, le=70000)
    spending_preference: Optional[Literal["budget", "balanced", "flexible"]] = None
    max_prep_time_mins: Optional[int] = Field(None, ge=5, le=240)
    currency: Optional[Literal["INR", "USD"]] = None
    theme: Optional[Literal["light", "dark"]] = None
    onboarded: Optional[bool] = None
    nutrition_target: Optional[NutritionTargetSchema] = None
    dietary_restriction: Optional[DietaryRestrictionSchema] = None
    allergies: Optional[list[str]] = None
    food_preference: Optional[FoodPreferenceSchema] = None
    utility_weights: Optional[UtilityWeightSchema] = None


# --- Ingredients & Recipes ---

class IngredientPriceSchema(ORMBase):
    price_per_100g_inr: float = Field(..., ge=0.0)
    market_note: str = "Estimated Indian retail price"
    is_estimated: bool = True
    updated_at: Optional[datetime] = None


class IngredientSchema(ORMBase):
    id: int
    name: str
    category: str
    calories_per_100g: float
    protein_per_100g: float
    carbs_per_100g: float
    fat_per_100g: float
    fibre_per_100g: Optional[float] = 0.0
    allergens_json: list[str] = Field(default_factory=list)
    dietary_class: str
    is_jain_friendly: bool
    data_source: str
    verification_status: str
    default_unit: str
    grams_per_unit: float
    price: Optional[IngredientPriceSchema] = None


class IngredientCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    category: str = Field(..., min_length=2, max_length=64)
    calories_per_100g: float = Field(..., ge=0, le=950)
    protein_per_100g: float = Field(..., ge=0, le=100)
    carbs_per_100g: float = Field(..., ge=0, le=100)
    fat_per_100g: float = Field(..., ge=0, le=100)
    fibre_per_100g: float = Field(0.0, ge=0, le=100)
    price_per_100g_inr: float = Field(..., ge=0, le=5000)
    allergens: list[str] = Field(default_factory=list)
    dietary_class: Literal["vegan", "vegetarian", "eggetarian", "non_vegetarian"] = "vegetarian"
    is_jain_friendly: bool = True
    data_source: str = "User Entered"
    verification_status: Literal["ifct_verified", "usda_verified", "estimated", "user_entered"] = "user_entered"
    default_unit: Literal["g", "ml", "pcs"] = "g"
    grams_per_unit: float = Field(1.0, gt=0)


class IngredientUpdateRequest(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    calories_per_100g: Optional[float] = Field(None, ge=0, le=950)
    protein_per_100g: Optional[float] = Field(None, ge=0, le=100)
    carbs_per_100g: Optional[float] = Field(None, ge=0, le=100)
    fat_per_100g: Optional[float] = Field(None, ge=0, le=100)
    fibre_per_100g: Optional[float] = Field(None, ge=0, le=100)
    price_per_100g_inr: Optional[float] = Field(None, ge=0, le=5000)
    market_note: Optional[str] = None


class RecipeIngredientOut(ORMBase):
    id: int
    ingredient_id: int
    ingredient_name: str = ""
    category: str = ""
    quantity_grams: float
    display_quantity: str
    is_optional: bool = False
    calories_contrib: float = 0.0
    protein_contrib: float = 0.0
    cost_contrib_inr: float = 0.0
    verification_status: str = "ifct_verified"


class RecipeNutritionOut(ORMBase):
    calories_per_serving: float
    protein_per_serving: float
    carbs_per_serving: float
    fat_per_serving: float
    fibre_per_serving: float
    estimated_cost_per_serving_inr: float
    verification_status: str


class RecipeOut(ORMBase):
    id: int
    name: str
    description: str
    meal_category: str
    eligible_slots_json: list[str]
    cuisine: str
    servings: float
    serving_label: str
    cooking_yield_factor: float
    prep_time_mins: int
    cook_time_mins: int
    difficulty: str
    spice_level: str
    equipment_json: list[str]
    allergens_json: list[str]
    dietary_tags_json: list[str]
    is_jain_friendly: bool
    primary_ingredient: str
    food_group: str
    instructions_json: list[str]
    image_key: str
    is_custom: bool
    is_favourite: bool
    nutrition: Optional[RecipeNutritionOut] = None
    ingredients: list[RecipeIngredientOut] = Field(default_factory=list)
    average_rating: Optional[float] = None
    rating_count: int = 0
    learned_taste_score: Optional[float] = None


class RecipeIngredientInput(BaseModel):
    ingredient_id: int
    quantity_grams: float = Field(..., gt=0, le=5000)
    display_quantity: str = "100g"
    is_optional: bool = False


class RecipeCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=140)
    description: str = Field(..., min_length=4)
    meal_category: str = "lunch"
    eligible_slots: list[str] = Field(default_factory=lambda: ["lunch", "dinner"])
    cuisine: str = "North Indian"
    servings: float = Field(1.0, gt=0, le=20)
    serving_label: str = "1 serving"
    cooking_yield_factor: float = Field(1.0, gt=0.2, le=4.0)
    prep_time_mins: int = Field(10, ge=0, le=240)
    cook_time_mins: int = Field(15, ge=0, le=240)
    difficulty: Literal["easy", "medium", "hard"] = "easy"
    spice_level: Literal["mild", "medium", "spicy"] = "medium"
    equipment: list[str] = Field(default_factory=lambda: ["stovetop"])
    primary_ingredient: str = "Mixed"
    food_group: str = "Balanced Meal"
    instructions: list[str] = Field(default_factory=list)
    image_key: str = "thali"
    is_jain_friendly: bool = False
    ingredients: list[RecipeIngredientInput] = Field(..., min_length=1)


# --- Optimization & Meal Planning ---

class PlannedMealOut(ORMBase):
    id: int
    plan_id: int
    day_index: int
    day_name: str
    slot_id: Optional[int] = None
    slot_key: str
    slot_name: str
    recipe_id: int
    servings: float
    is_locked: bool
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    fibre_g: float
    cost_inr: float
    prep_time_mins: int
    recipe: Optional[RecipeOut] = None
    is_consumed: bool = False


class PlanExplanation(BaseModel):
    headline: str
    summary: str
    nutrition_reasoning: str
    budget_reasoning: str
    taste_reasoning: str
    variety_reasoning: str
    practicality_reasoning: str
    compromises: list[str] = Field(default_factory=list)
    pantry_utilized: list[str] = Field(default_factory=list)
    solver_status: str = "OPTIMAL"
    candidates_evaluated: int = 0
    solve_time_ms: float = 0.0
    weights_used: dict[str, float] = Field(default_factory=dict)


class MealPlanOut(ORMBase):
    id: int
    user_id: int
    plan_type: str
    plan_date: str
    title: str
    total_calories: float
    total_protein_g: float
    total_carbs_g: float
    total_fat_g: float
    total_fibre_g: float
    total_cost_inr: float
    utility_score: float
    nutrition_score: float
    budget_score: float
    taste_score: float
    variety_score: float
    practicality_score: float
    explanation_json: dict[str, Any] = Field(default_factory=dict)
    status: str
    created_at: datetime
    meals: list[PlannedMealOut] = Field(default_factory=list)


class GeneratePlanRequest(BaseModel):
    plan_date: Optional[str] = None
    respect_locks: bool = True
    seed_offset: int = 0


class ReplaceMealRequest(BaseModel):
    reoptimize_rest: bool = False
    preferred_recipe_id: Optional[int] = None


class PortionAdjustRequest(BaseModel):
    servings: float = Field(..., ge=0.25, le=5.0)


class AddCustomMealRequest(BaseModel):
    recipe_id: int
    slot_key: str
    slot_name: Optional[str] = None
    day_index: int = Field(0, ge=0, le=6)
    servings: float = Field(1.0, ge=0.25, le=5.0)


class MarkConsumedRequest(BaseModel):
    consumed_date: Optional[str] = None
    servings: Optional[float] = Field(None, ge=0.25, le=5.0)
    notes: Optional[str] = None


class LockDayRequest(BaseModel):
    is_locked: bool = True


# --- Ratings, Pantry, Grocery, Analytics ---

class MealRatingRequest(BaseModel):
    recipe_id: int
    rating: int = Field(..., ge=1, le=5)
    feedback: Optional[str] = Field(None, max_length=300)
    was_consumed: bool = True


class MealRatingOut(ORMBase):
    id: int
    recipe_id: int
    recipe_name: str = ""
    rating: int
    feedback: Optional[str] = None
    was_consumed: bool
    rated_at: datetime


class PantryItemCreateRequest(BaseModel):
    ingredient_id: int
    quantity: float = Field(..., gt=0, le=50000)
    unit: Literal["g", "ml", "pcs"] = "g"
    expiry_date: Optional[str] = None
    estimated_price_inr: Optional[float] = Field(None, ge=0)


class PantryItemUpdateRequest(BaseModel):
    quantity: Optional[float] = Field(None, ge=0, le=50000)
    unit: Optional[Literal["g", "ml", "pcs"]] = None
    expiry_date: Optional[str] = None
    estimated_price_inr: Optional[float] = Field(None, ge=0)


class PantryItemOut(ORMBase):
    id: int
    ingredient_id: int
    ingredient_name: str = ""
    category: str = ""
    quantity: float
    unit: str
    quantity_grams: float
    expiry_date: Optional[str] = None
    estimated_price_inr: Optional[float] = None
    expiry_status: str = "ok"  # ok | expiring_soon | expired
    days_until_expiry: Optional[int] = None
    updated_at: datetime


class ShoppingListItemOut(ORMBase):
    id: int
    ingredient_id: Optional[int] = None
    ingredient_name: str
    category: str
    required_grams: float
    pantry_grams: float
    to_buy_grams: float
    estimated_cost_inr: float
    is_purchased: bool
    is_manual: bool


class ShoppingListOut(ORMBase):
    id: int
    plan_id: Optional[int] = None
    title: str
    scope: str
    created_at: datetime
    total_estimated_cost_inr: float = 0.0
    items: list[ShoppingListItemOut] = Field(default_factory=list)


class ManualGroceryItemRequest(BaseModel):
    ingredient_name: str = Field(..., min_length=2, max_length=120)
    category: str = "Other"
    to_buy_grams: float = Field(100.0, gt=0)
    estimated_cost_inr: float = Field(20.0, ge=0)


class ConsumedMealOut(ORMBase):
    id: int
    planned_meal_id: Optional[int] = None
    recipe_id: int
    recipe_name: str = ""
    consumed_date: str
    slot_name: str
    servings: float
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    fibre_g: float
    cost_inr: float
    notes: Optional[str] = None
    logged_at: datetime


class MealHistoryOut(ORMBase):
    id: int
    event_type: str
    plan_id: Optional[int] = None
    recipe_id: Optional[int] = None
    summary: str
    details_json: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
