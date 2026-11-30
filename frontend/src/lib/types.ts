export interface NutritionTarget {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number | null;
  calorie_tolerance_pct: number;
  protein_tolerance_pct: number;
  carbs_tolerance_pct: number;
  fat_tolerance_pct: number;
  fibre_tolerance_pct: number;
  estimation_method: string;
  safety_acknowledged: boolean;
}

export interface DietaryRestriction {
  dietary_pattern: "vegetarian" | "vegan" | "eggetarian" | "non_vegetarian" | "jain_friendly";
  custom_exclusions_json: string[];
  relaxed_budget: boolean;
}

export interface Allergy {
  id?: number;
  allergen_name: string;
  is_custom: boolean;
}

export interface FoodPreference {
  favourite_ingredient_ids_json: number[];
  disliked_ingredient_ids_json: number[];
  preferred_cuisines_json: string[];
  preferred_categories_json: string[];
  spice_level: "mild" | "medium" | "spicy";
  prep_preference: "quick" | "balanced" | "traditional";
}

export interface UtilityWeights {
  w_nutrition: number;
  w_budget: number;
  w_taste: number;
  w_variety: number;
  w_practicality: number;
}

export interface MealSlot {
  id?: number;
  slot_key: string;
  display_name: string;
  slot_order: number;
  target_calorie_share: number;
  is_enabled: boolean;
}

export interface UserProfile {
  id: number;
  name: string;
  age: number;
  sex: string | null;
  height_cm: number;
  weight_kg: number;
  activity_level: "sedentary" | "light" | "moderate" | "active" | "very_active";
  dietary_objective: "maintain" | "weight_loss" | "weight_gain" | "general_healthy";
  daily_budget_inr: number;
  weekly_budget_inr: number;
  spending_preference: "budget" | "balanced" | "flexible";
  max_prep_time_mins: number;
  currency: "INR" | "USD";
  theme: "light" | "dark";
  is_demo: boolean;
  onboarded: boolean;
  nutrition_target: NutritionTarget | null;
  dietary_restriction: DietaryRestriction | null;
  allergies: Allergy[];
  food_preference: FoodPreference | null;
  utility_weights: UtilityWeights | null;
  meal_slots: MealSlot[];
  safety_warnings: string[];
  disclaimer: string;
}

export interface IngredientPrice {
  price_per_100g_inr: number;
  market_note: string;
  is_estimated: boolean;
  updated_at?: string;
}

export interface Ingredient {
  id: number;
  name: string;
  category: string;
  calories_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
  fibre_per_100g: number | null;
  allergens_json: string[];
  dietary_class: string;
  is_jain_friendly: boolean;
  data_source: string;
  verification_status: string;
  default_unit: "g" | "ml" | "pcs";
  grams_per_unit: number;
  price: IngredientPrice | null;
}

export interface RecipeIngredient {
  id: number;
  ingredient_id: number;
  ingredient_name: string;
  category: string;
  quantity_grams: number;
  display_quantity: string;
  is_optional: boolean;
  calories_contrib: number;
  protein_contrib: number;
  cost_contrib_inr: number;
  verification_status: string;
}

export interface RecipeNutrition {
  calories_per_serving: number;
  protein_per_serving: number;
  carbs_per_serving: number;
  fat_per_serving: number;
  fibre_per_serving: number;
  estimated_cost_per_serving_inr: number;
  verification_status: string;
}

export interface Recipe {
  id: number;
  name: string;
  description: string;
  meal_category: string;
  eligible_slots_json: string[];
  cuisine: string;
  servings: number;
  serving_label: string;
  cooking_yield_factor: number;
  prep_time_mins: number;
  cook_time_mins: number;
  difficulty: string;
  spice_level: string;
  equipment_json: string[];
  allergens_json: string[];
  dietary_tags_json: string[];
  is_jain_friendly: boolean;
  primary_ingredient: string;
  food_group: string;
  instructions_json: string[];
  image_key: string;
  is_custom: boolean;
  is_favourite: boolean;
  nutrition: RecipeNutrition | null;
  ingredients: RecipeIngredient[];
  average_rating: number | null;
  rating_count: number;
  learned_taste_score: number | null;
}

export interface PlannedMeal {
  id: number;
  plan_id: number;
  day_index: number;
  day_name: string;
  slot_id: number | null;
  slot_key: string;
  slot_name: string;
  recipe_id: number;
  servings: number;
  is_locked: boolean;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number;
  cost_inr: number;
  prep_time_mins: number;
  recipe: Recipe | null;
  is_consumed: boolean;
}

export interface PlanExplanation {
  headline: string;
  summary: string;
  nutrition_reasoning: string;
  budget_reasoning: string;
  taste_reasoning: string;
  variety_reasoning: string;
  practicality_reasoning: string;
  compromises: string[];
  pantry_utilized: string[];
  solver_status: string;
  candidates_evaluated: number;
  solve_time_ms: number;
  weights_used: Record<string, number>;
}

export interface MealPlan {
  id: number;
  user_id: number;
  plan_type: "daily" | "weekly";
  plan_date: string;
  title: string;
  total_calories: number;
  total_protein_g: number;
  total_carbs_g: number;
  total_fat_g: number;
  total_fibre_g: number;
  total_cost_inr: number;
  utility_score: number;
  nutrition_score: number;
  budget_score: number;
  taste_score: number;
  variety_score: number;
  practicality_score: number;
  explanation_json: PlanExplanation;
  status: string;
  created_at: string;
  meals: PlannedMeal[];
}

export interface PantryItem {
  id: number;
  ingredient_id: number;
  ingredient_name: string;
  category: string;
  quantity: number;
  unit: "g" | "ml" | "pcs";
  quantity_grams: number;
  expiry_date: string | null;
  estimated_price_inr: number | null;
  expiry_status: "ok" | "expiring_soon" | "expired";
  days_until_expiry: number | null;
  updated_at: string;
}

export interface ShoppingListItem {
  id: number;
  ingredient_id: number | null;
  ingredient_name: string;
  category: string;
  required_grams: number;
  pantry_grams: number;
  to_buy_grams: number;
  estimated_cost_inr: number;
  is_purchased: boolean;
  is_manual: boolean;
}

export interface ShoppingList {
  id: number;
  plan_id: number | null;
  title: string;
  scope: string;
  created_at: string;
  total_estimated_cost_inr: number;
  items: ShoppingListItem[];
}

export interface MealRating {
  id: number;
  recipe_id: number;
  recipe_name: string;
  rating: number;
  feedback: string | null;
  was_consumed: boolean;
  rated_at: string;
}

export interface ConsumedMeal {
  id: number;
  planned_meal_id: number | null;
  recipe_id: number;
  recipe_name: string;
  consumed_date: string;
  slot_name: string;
  servings: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number;
  cost_inr: number;
  notes: string | null;
  logged_at: string;
}

export interface MealHistoryEvent {
  id: number;
  event_type: string;
  plan_id: number | null;
  recipe_id: number | null;
  summary: string;
  details_json: Record<string, unknown>;
  created_at: string;
}

export interface AnalyticsDashboard {
  targets: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    fibre_g: number;
  };
  planned_daily: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    fibre_g: number;
    cost_inr: number;
  };
  consumed_today: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    fibre_g: number;
    cost_inr: number;
    meals_logged: number;
  };
  statuses: Record<string, "below" | "within" | "above">;
  budget: {
    daily_limit_inr: number;
    weekly_limit_inr: number;
    planned_daily_inr: number;
    remaining_daily_inr: number;
    estimated_weekly_inr: number;
    avg_daily_spending_inr: number;
  };
  meal_wise: Array<{
    slot_name: string;
    recipe_name: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    fibre_g: number;
    cost_inr: number;
  }>;
  weekly_trends: Array<{
    day: string;
    day_full: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    cost_inr: number;
    target_calories: number;
  }>;
  variety: {
    unique_recipes: number;
    total_meals: number;
    by_cuisine: Array<{ name: string; count: number }>;
    by_food_group: Array<{ name: string; count: number }>;
  };
  utility_scores: {
    utility: number;
    nutrition: number;
    budget: number;
    taste: number;
    variety: number;
    practicality: number;
  };
}
