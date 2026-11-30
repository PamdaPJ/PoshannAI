import type {
  AnalyticsDashboard,
  ConsumedMeal,
  Ingredient,
  MealHistoryEvent,
  MealPlan,
  MealRating,
  MealSlot,
  PantryItem,
  Recipe,
  ShoppingList,
  UserProfile,
} from "./types";

export class ApiError extends Error {
  detail: unknown;
  status: number;
  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = await res.text();
    }
    const detail = (body as { detail?: unknown })?.detail ?? body;
    const msg =
      typeof detail === "string"
        ? detail
        : (detail as { message?: string })?.message ?? `Request failed (${res.status})`;
    throw new ApiError(msg, res.status, detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export function formatCurrency(amountInr: number, currency: "INR" | "USD" = "INR"): string {
  if (currency === "USD") {
    return `$${(amountInr / 84).toFixed(2)}`;
  }
  return `₹${amountInr.toFixed(0)}`;
}

export const api = {
  // Profile
  getProfile: () => request<UserProfile>("/api/profile"),
  updateProfile: (payload: Record<string, unknown>) =>
    request<UserProfile>("/api/profile", { method: "PUT", body: JSON.stringify(payload) }),
  updateMealSlots: (slots: MealSlot[]) =>
    request<UserProfile>("/api/profile/slots", { method: "PUT", body: JSON.stringify({ slots }) }),
  estimateTargets: (payload: {
    age: number;
    sex: string | null;
    height_cm: number;
    weight_kg: number;
    activity_level: string;
    dietary_objective: string;
  }) =>
    request<{
      bmr: number;
      tdee: number;
      calories: number;
      protein_g: number;
      carbs_g: number;
      fat_g: number;
      fibre_g: number;
      warnings: string[];
      disclaimer: string;
    }>("/api/profile/estimate-targets", { method: "POST", body: JSON.stringify(payload) }),
  exportData: () => request<Record<string, unknown>>("/api/profile/export"),
  resetDemo: () => request<UserProfile>("/api/profile/reset-demo", { method: "POST" }),
  resetDatabase: () => request<UserProfile>("/api/profile/reset-database?confirm=true", { method: "POST" }),

  // Ingredients & Recipes
  getIngredients: (params?: { search?: string; category?: string }) => {
    const sp = new URLSearchParams();
    if (params?.search) sp.set("search", params.search);
    if (params?.category && params.category !== "all") sp.set("category", params.category);
    return request<Ingredient[]>(`/api/ingredients?${sp.toString()}`);
  },
  createIngredient: (payload: Record<string, unknown>) =>
    request<Ingredient>("/api/ingredients", { method: "POST", body: JSON.stringify(payload) }),
  updateIngredient: (id: number, payload: Record<string, unknown>) =>
    request<Ingredient>(`/api/ingredients/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  getRecipes: (params?: Record<string, string | number | boolean | undefined>) => {
    const sp = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== "" && v !== "all" && v !== false) {
          sp.set(k, String(v));
        }
      });
    }
    return request<Recipe[]>(`/api/recipes?${sp.toString()}`);
  },
  getRecipe: (id: number) => request<Recipe>(`/api/recipes/${id}`),
  createRecipe: (payload: Record<string, unknown>) =>
    request<Recipe>("/api/recipes", { method: "POST", body: JSON.stringify(payload) }),
  deleteRecipe: (id: number) => request<{ deleted: boolean }>(`/api/recipes/${id}`, { method: "DELETE" }),
  toggleFavourite: (id: number) =>
    request<{ recipe_id: number; is_favourite: boolean }>(`/api/recipes/${id}/favourite`, { method: "POST" }),

  // Ratings
  getRatings: () => request<MealRating[]>("/api/ratings"),
  addRating: (payload: { recipe_id: number; rating: number; feedback?: string; was_consumed?: boolean }) =>
    request<MealRating>("/api/ratings", { method: "POST", body: JSON.stringify(payload) }),
  editRating: (id: number, payload: { recipe_id: number; rating: number; feedback?: string; was_consumed?: boolean }) =>
    request<MealRating>(`/api/ratings/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteRating: (id: number) => request<{ deleted: boolean }>(`/api/ratings/${id}`, { method: "DELETE" }),

  // Plans
  getActivePlan: (planType: "daily" | "weekly") => request<MealPlan | null>(`/api/plans/active?plan_type=${planType}`),
  generateDailyPlan: (payload?: { plan_date?: string; respect_locks?: boolean; seed_offset?: number }) =>
    request<MealPlan>("/api/plans/daily/generate", { method: "POST", body: JSON.stringify(payload || {}) }),
  generateWeeklyPlan: (payload?: { plan_date?: string; respect_locks?: boolean; seed_offset?: number }) =>
    request<MealPlan>("/api/plans/weekly/generate", { method: "POST", body: JSON.stringify(payload || {}) }),
  regenerateWeeklyDay: (planId: number, dayIndex: number) =>
    request<MealPlan>(`/api/plans/weekly/${planId}/regenerate-day/${dayIndex}`, { method: "POST" }),
  lockWeeklyDay: (planId: number, dayIndex: number, isLocked: boolean) =>
    request<MealPlan>(`/api/plans/weekly/${planId}/lock-day/${dayIndex}`, {
      method: "POST",
      body: JSON.stringify({ is_locked: isLocked }),
    }),
  replaceMeal: (mealId: number, payload?: { reoptimize_rest?: boolean; preferred_recipe_id?: number }) =>
    request<MealPlan>(`/api/plans/meals/${mealId}/replace`, { method: "POST", body: JSON.stringify(payload || {}) }),
  adjustPortion: (mealId: number, servings: number) =>
    request<MealPlan>(`/api/plans/meals/${mealId}/portion`, {
      method: "PATCH",
      body: JSON.stringify({ servings }),
    }),
  toggleLockMeal: (mealId: number) =>
    request<MealPlan>(`/api/plans/meals/${mealId}/lock`, { method: "PATCH" }),
  markConsumed: (mealId: number, payload?: { servings?: number; notes?: string }) =>
    request<ConsumedMeal>(`/api/plans/meals/${mealId}/consume`, {
      method: "POST",
      body: JSON.stringify(payload || {}),
    }),
  addCustomMeal: (
    planId: number,
    payload: { recipe_id: number; slot_key: string; slot_name?: string; day_index?: number; servings?: number }
  ) => request<MealPlan>(`/api/plans/${planId}/custom-meal`, { method: "POST", body: JSON.stringify(payload) }),
  removeMeal: (mealId: number) => request<MealPlan>(`/api/plans/meals/${mealId}`, { method: "DELETE" }),
  getHistory: () =>
    request<{ plans: MealPlan[]; consumed_meals: ConsumedMeal[]; events: MealHistoryEvent[] }>("/api/plans/history"),
  deleteConsumed: (id: number) => request<{ deleted: boolean }>(`/api/plans/consumed/${id}`, { method: "DELETE" }),

  // Pantry
  getPantry: () => request<PantryItem[]>("/api/pantry"),
  addPantryItem: (payload: {
    ingredient_id: number;
    quantity: number;
    unit: "g" | "ml" | "pcs";
    expiry_date?: string | null;
    estimated_price_inr?: number | null;
  }) => request<PantryItem>("/api/pantry", { method: "POST", body: JSON.stringify(payload) }),
  updatePantryItem: (id: number, payload: Record<string, unknown>) =>
    request<PantryItem>(`/api/pantry/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deletePantryItem: (id: number) => request<{ deleted: boolean }>(`/api/pantry/${id}`, { method: "DELETE" }),

  // Grocery
  getGrocery: (scope: "daily" | "weekly") => request<ShoppingList | null>(`/api/grocery?scope=${scope}`),
  syncGrocery: (scope: "daily" | "weekly") =>
    request<ShoppingList>(`/api/grocery/sync?scope=${scope}`, { method: "POST" }),
  toggleGroceryItem: (itemId: number) =>
    request<{ id: number; is_purchased: boolean }>(`/api/grocery/items/${itemId}`, { method: "PATCH" }),
  addManualGroceryItem: (
    listId: number,
    payload: { ingredient_name: string; category: string; to_buy_grams: number; estimated_cost_inr: number }
  ) => request<ShoppingList>(`/api/grocery/${listId}/items`, { method: "POST", body: JSON.stringify(payload) }),
  deleteGroceryItem: (itemId: number) => request<{ deleted: boolean }>(`/api/grocery/items/${itemId}`, { method: "DELETE" }),

  // Analytics
  getAnalytics: () => request<AnalyticsDashboard>("/api/analytics/dashboard"),
};
