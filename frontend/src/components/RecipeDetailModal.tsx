import { useState } from "react";
import { Clock, Heart, Plus, Star } from "lucide-react";
import { api, formatCurrency } from "@/lib/api";
import type { MealSlot, Recipe } from "@/lib/types";
import { RecipeImage } from "./RecipeImage";
import { AlertBox, Badge, Button, Input, Modal, Select } from "./ui";

export function RecipeDetailModal({
  recipe,
  open,
  onClose,
  currency = "INR",
  slots = [],
  activeDailyPlanId,
  onRecipeUpdated,
  onAddedToPlan,
}: {
  recipe: Recipe | null;
  open: boolean;
  onClose: () => void;
  currency?: "INR" | "USD";
  slots?: MealSlot[];
  activeDailyPlanId?: number | null;
  onRecipeUpdated?: () => void;
  onAddedToPlan?: () => void;
}) {
  const [servings, setServings] = useState(1.0);
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState("");
  const [targetSlot, setTargetSlot] = useState(slots[0]?.slot_key || "lunch");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!recipe) return null;
  const nut = recipe.nutrition;

  const handleToggleFav = async () => {
    setSaving(true);
    try {
      await api.toggleFavourite(recipe.id);
      onRecipeUpdated?.();
      setStatusMsg(recipe.is_favourite ? "Removed from favourites." : "Saved to favourites!");
    } finally {
      setSaving(false);
    }
  };

  const handleRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.addRating({
        recipe_id: recipe.id,
        rating,
        feedback: feedback.trim() || undefined,
        was_consumed: true,
      });
      setFeedback("");
      setStatusMsg("Rating saved! PoshannAI will factor this into future taste utility.");
      onRecipeUpdated?.();
    } finally {
      setSaving(false);
    }
  };

  const handleAddToPlan = async () => {
    if (!activeDailyPlanId) return;
    setSaving(true);
    try {
      await api.addCustomMeal(activeDailyPlanId, {
        recipe_id: recipe.id,
        slot_key: targetSlot,
        servings,
      });
      setStatusMsg("Added to today's meal plan and recalculated nutrition!");
      onAddedToPlan?.();
    } catch (err: unknown) {
      setStatusMsg((err as Error).message || "Could not add meal.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={recipe.name} maxWidth="max-w-3xl">
      <div className="space-y-5">
        {statusMsg && <AlertBox variant="success">{statusMsg}</AlertBox>}

        <div className="grid gap-4 md:grid-cols-[220px_1fr]">
          <RecipeImage imageKey={recipe.image_key} name={recipe.name} className="h-44 w-full" />
          <div className="space-y-3">
            <p className="text-sm text-[#44403c] dark:text-[#c7c5bc]">{recipe.description}</p>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="green">{recipe.cuisine}</Badge>
              <Badge variant="neutral">{recipe.meal_category}</Badge>
              <Badge variant="neutral">
                <Clock className="h-3 w-3" /> {recipe.prep_time_mins}m prep + {recipe.cook_time_mins}m cook
              </Badge>
              <Badge variant="neutral">Yield factor {recipe.cooking_yield_factor}x</Badge>
              {recipe.is_jain_friendly && <Badge variant="green">Jain-friendly</Badge>}
              {recipe.allergens_json.map((a) => (
                <Badge key={a} variant="red">
                  Allergen: {a}
                </Badge>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs font-medium">
                Scale servings:
                <Select
                  className="h-8 w-24"
                  value={String(servings)}
                  onChange={(e) => setServings(parseFloat(e.target.value))}
                >
                  {[0.5, 0.75, 1.0, 1.25, 1.5, 2.0].map((v) => (
                    <option key={v} value={String(v)}>
                      {v}x
                    </option>
                  ))}
                </Select>
              </label>
              <Button variant="outline" size="sm" onClick={handleToggleFav} disabled={saving}>
                <Heart className={`h-3.5 w-3.5 ${recipe.is_favourite ? "fill-red-500 text-red-500" : ""}`} />
                {recipe.is_favourite ? "Favourited" : "Save Favourite"}
              </Button>
            </div>
          </div>
        </div>

        {/* Nutrition Box */}
        {nut && (
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#eceae0] bg-[#faf9f5] p-3.5 text-center sm:grid-cols-6 dark:border-[#253129] dark:bg-[#111613]">
            <div>
              <div className="text-[11px] text-[#6b675f]">Calories</div>
              <div className="text-sm font-bold tabular-nums">{(nut.calories_per_serving * servings).toFixed(0)} kcal</div>
            </div>
            <div>
              <div className="text-[11px] text-[#6b675f]">Protein</div>
              <div className="text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {(nut.protein_per_serving * servings).toFixed(1)}g
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#6b675f]">Carbs</div>
              <div className="text-sm font-bold tabular-nums">{(nut.carbs_per_serving * servings).toFixed(1)}g</div>
            </div>
            <div>
              <div className="text-[11px] text-[#6b675f]">Fat</div>
              <div className="text-sm font-bold tabular-nums">{(nut.fat_per_serving * servings).toFixed(1)}g</div>
            </div>
            <div>
              <div className="text-[11px] text-[#6b675f]">Fibre</div>
              <div className="text-sm font-bold tabular-nums">{(nut.fibre_per_serving * servings).toFixed(1)}g</div>
            </div>
            <div>
              <div className="text-[11px] text-[#6b675f]">Est. Cost</div>
              <div className="text-sm font-bold tabular-nums text-brand-800 dark:text-brand-300">
                {formatCurrency(nut.estimated_cost_per_serving_inr * servings, currency)}
              </div>
            </div>
          </div>
        )}

        {/* Ingredients & Instructions */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[#eceae0] p-3.5 dark:border-[#253129]">
            <h4 className="mb-2 text-sm font-semibold">Ingredients ({recipe.serving_label})</h4>
            <ul className="space-y-1.5 text-xs">
              {recipe.ingredients.map((ri) => (
                <li key={ri.id} className="flex items-center justify-between gap-2 border-b border-dashed border-[#eceae0] pb-1 last:border-0 dark:border-[#253129]">
                  <div>
                    <span className="font-medium">{ri.ingredient_name}</span>
                    <span className="ml-1.5 text-[10px] text-[#6b675f]">({ri.verification_status})</span>
                  </div>
                  <span className="tabular-nums text-[#44403c] dark:text-[#c7c5bc]">
                    {(ri.quantity_grams * servings).toFixed(0)}g • {(ri.calories_contrib * servings).toFixed(0)} kcal
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-[#eceae0] p-3.5 dark:border-[#253129]">
            <h4 className="mb-2 text-sm font-semibold">Cooking Instructions</h4>
            <ol className="list-decimal space-y-1.5 pl-4 text-xs text-[#44403c] dark:text-[#c7c5bc]">
              {recipe.instructions_json.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </div>
        </div>

        {/* Add to Plan + Rate Recipe */}
        <div className="grid gap-4 border-t border-[#eceae0] pt-4 md:grid-cols-2 dark:border-[#253129]">
          {activeDailyPlanId && slots.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#6b675f]">
                Add to Active Daily Plan
              </h4>
              <div className="flex gap-2">
                <Select value={targetSlot} onChange={(e) => setTargetSlot(e.target.value)} className="h-9">
                  {slots.filter((s) => s.is_enabled).map((s) => (
                    <option key={s.slot_key} value={s.slot_key}>
                      {s.display_name}
                    </option>
                  ))}
                </Select>
                <Button onClick={handleAddToPlan} disabled={saving}>
                  <Plus className="h-4 w-4" /> Add
                </Button>
              </div>
            </div>
          )}

          <form onSubmit={handleRate} className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#6b675f]">
              Rate Recipe (Teaches Optimizer)
            </h4>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  type="button"
                  key={star}
                  onClick={() => setRating(star)}
                  className="p-0.5"
                >
                  <Star
                    className={`h-5 w-5 ${
                      star <= rating ? "fill-amber-400 text-amber-500" : "text-[#d6d0c0]"
                    }`}
                  />
                </button>
              ))}
              {recipe.learned_taste_score !== null && (
                <span className="ml-2 text-xs text-[#6b675f]">
                  Learned taste: {(recipe.learned_taste_score * 100).toFixed(0)}%
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="Optional note (e.g. loved texture, too spicy)"
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
              />
              <Button type="submit" variant="secondary" disabled={saving}>
                Save
              </Button>
            </div>
          </form>
        </div>
      </div>
    </Modal>
  );
}
