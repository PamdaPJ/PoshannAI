import { useEffect, useState } from "react";
import { Plus, RefreshCw, Sparkles } from "lucide-react";
import { api, ApiError, formatCurrency } from "@/lib/api";
import type { MealPlan, PlannedMeal, Recipe, UserProfile } from "@/lib/types";
import { ExplainabilityPanel } from "@/components/ExplainabilityPanel";
import { MealCard } from "@/components/MealCard";
import { RecipeDetailModal } from "@/components/RecipeDetailModal";
import { AlertBox, Badge, Button, Card, Input, Modal, ProgressBar, Select } from "@/components/ui";

interface InfeasibleDetail {
  message?: string;
  conflicts?: string[];
  suggestions?: string[];
}

export function MealPlanPage({ profile }: { profile: UserProfile }) {
  const [plan, setPlan] = useState<MealPlan | null>(null);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [seedCounter, setSeedCounter] = useState(0);
  const [infeasible, setInfeasible] = useState<InfeasibleDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [customRecipeId, setCustomRecipeId] = useState<number>(0);
  const [customSlotKey, setCustomSlotKey] = useState<string>(
    profile.meal_slots.find((s) => s.is_enabled)?.slot_key || "lunch"
  );
  const [customServings, setCustomServings] = useState<number>(1.0);

  const loadPlan = async () => {
    setLoading(true);
    try {
      const [active, allRecipes] = await Promise.all([
        api.getActivePlan("daily"),
        api.getRecipes(),
      ]);
      setPlan(active);
      setRecipes(allRecipes);
      if (allRecipes.length > 0 && customRecipeId === 0) {
        setCustomRecipeId(allRecipes[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlan();
  }, []);

  const handleError = (err: unknown) => {
    if (err instanceof ApiError && err.status === 422 && typeof err.detail === "object" && err.detail) {
      setInfeasible(err.detail as InfeasibleDetail);
      setError(null);
    } else {
      setError((err as Error).message || "Operation failed.");
      setInfeasible(null);
    }
  };

  const handleGenerate = async (incrementSeed = false) => {
    setBusy(true);
    setError(null);
    setInfeasible(null);
    const nextSeed = incrementSeed ? seedCounter + 1 : 0;
    if (incrementSeed) setSeedCounter(nextSeed);
    try {
      const res = await api.generateDailyPlan({ respect_locks: true, seed_offset: nextSeed });
      setPlan(res);
      setToast("Optimized daily meal schedule generated.");
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleReplace = async (meal: PlannedMeal, reoptimizeRest: boolean) => {
    setBusy(true);
    setError(null);
    setInfeasible(null);
    try {
      const res = await api.replaceMeal(meal.id, { reoptimize_rest: reoptimizeRest });
      setPlan(res);
      setToast(
        reoptimizeRest
          ? `Replaced ${meal.slot_name} and re-fitted unlocked meals.`
          : `Intelligently replaced ${meal.slot_name} within remaining macros and budget.`
      );
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const handlePortionChange = async (meal: PlannedMeal, servings: number) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.adjustPortion(meal.id, servings);
      setPlan(res);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleLock = async (meal: PlannedMeal) => {
    setBusy(true);
    try {
      const res = await api.toggleLockMeal(meal.id);
      setPlan(res);
    } finally {
      setBusy(false);
    }
  };

  const handleMarkConsumed = async (meal: PlannedMeal) => {
    setBusy(true);
    try {
      await api.markConsumed(meal.id, { servings: meal.servings });
      const refreshed = await api.getActivePlan("daily");
      setPlan(refreshed);
      setToast(`Logged "${meal.recipe?.name}" as consumed.`);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMeal = async (meal: PlannedMeal) => {
    setBusy(true);
    try {
      const res = await api.removeMeal(meal.id);
      setPlan(res);
    } finally {
      setBusy(false);
    }
  };

  const handleAddCustomMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || !customRecipeId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.addCustomMeal(plan.id, {
        recipe_id: customRecipeId,
        slot_key: customSlotKey,
        servings: customServings,
      });
      setPlan(res);
      setCustomOpen(false);
      setToast("Custom meal added and daily totals recalculated.");
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const nt = profile.nutrition_target;
  const targetCals = nt?.calories || 2150;
  const targetProt = nt?.protein_g || 82;
  const targetCarbs = nt?.carbs_g || 270;
  const targetFat = nt?.fat_g || 64;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Daily Meal Plan</h1>
          <p className="text-sm text-[#6b675f] dark:text-[#9ca39b]">
            Every replacement, lock, or portion tweak recalculates nutrition, budget, and utility in real time.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {plan && (
            <Button variant="outline" onClick={() => setCustomOpen(true)} disabled={busy}>
              <Plus className="h-4 w-4" /> Add Custom Meal
            </Button>
          )}
          {plan && (
            <Button variant="secondary" onClick={() => handleGenerate(true)} disabled={busy}>
              <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
              Regenerate Plan
            </Button>
          )}
          <Button onClick={() => handleGenerate(false)} disabled={busy}>
            <Sparkles className="h-4 w-4" />
            {busy ? "Optimizing..." : "Generate My Meal Plan"}
          </Button>
        </div>
      </div>

      {toast && <AlertBox variant="success">{toast}</AlertBox>}
      {error && <AlertBox variant="error" title="Error">{error}</AlertBox>}

      {infeasible && (
        <AlertBox variant="error" title="No Feasible Schedule Found Under Current Constraints">
          <p className="font-medium">{infeasible.message}</p>
          {infeasible.conflicts && infeasible.conflicts.length > 0 && (
            <ul className="mt-1.5 list-disc pl-4 space-y-0.5">
              {infeasible.conflicts.map((c, idx) => (
                <li key={idx}>{c}</li>
              ))}
            </ul>
          )}
          {infeasible.suggestions && infeasible.suggestions.length > 0 && (
            <div className="mt-2 rounded-lg bg-white/60 p-2 dark:bg-black/20">
              <p className="font-semibold">Suggested Adjustments:</p>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {infeasible.suggestions.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ul>
            </div>
          )}
        </AlertBox>
      )}

      {loading ? (
        <Card className="p-10 text-center text-sm text-[#6b675f]">Loading daily meal plan...</Card>
      ) : !plan ? (
        <Card className="p-10 text-center">
          <Sparkles className="mx-auto mb-3 h-10 w-10 text-brand-600" />
          <h2 className="text-base font-semibold">Ready to Build Your Personalized Daily Plan</h2>
          <p className="mx-auto mt-1 max-w-lg text-xs text-[#6b675f]">
            PoshannAI's OR-Tools CP-SAT engine will evaluate eligible Indian dishes against your{" "}
            {targetCals} kcal target, {formatCurrency(profile.daily_budget_inr, profile.currency)} daily budget,
            dietary pattern, allergies, and learned taste scores.
          </p>
          <Button className="mt-5" onClick={() => handleGenerate(false)} disabled={busy}>
            <Sparkles className="h-4 w-4" /> Generate My Meal Plan
          </Button>
        </Card>
      ) : (
        <>
          {/* Live Nutrition & Budget Summary Bar */}
          <Card className="p-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#6b675f]">Calories</span>
                  <span className="font-semibold tabular-nums">
                    {plan.total_calories.toFixed(0)} / {targetCals.toFixed(0)}
                  </span>
                </div>
                <ProgressBar value={plan.total_calories} max={targetCals} />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#6b675f]">Protein</span>
                  <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {plan.total_protein_g.toFixed(1)}g / {targetProt.toFixed(0)}g
                  </span>
                </div>
                <ProgressBar value={plan.total_protein_g} max={targetProt} colorClass="bg-emerald-600" />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#6b675f]">Carbs</span>
                  <span className="font-semibold tabular-nums">
                    {plan.total_carbs_g.toFixed(1)}g / {targetCarbs.toFixed(0)}g
                  </span>
                </div>
                <ProgressBar value={plan.total_carbs_g} max={targetCarbs} colorClass="bg-amber-500" />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#6b675f]">Fat</span>
                  <span className="font-semibold tabular-nums">
                    {plan.total_fat_g.toFixed(1)}g / {targetFat.toFixed(0)}g
                  </span>
                </div>
                <ProgressBar value={plan.total_fat_g} max={targetFat} colorClass="bg-violet-500" />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#6b675f]">Est. Cost</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(plan.total_cost_inr, profile.currency)} /{" "}
                    {formatCurrency(profile.daily_budget_inr, profile.currency)}
                  </span>
                </div>
                <ProgressBar
                  value={plan.total_cost_inr}
                  max={profile.daily_budget_inr}
                  colorClass={plan.total_cost_inr > profile.daily_budget_inr ? "bg-red-500" : "bg-sky-600"}
                />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#eceae0] pt-2.5 text-xs text-[#6b675f] dark:border-[#253129]">
              <span>Fibre: {plan.total_fibre_g.toFixed(1)}g • Prices are estimated retail figures</span>
              <Badge variant="green">Overall Utility: {(plan.utility_score * 100).toFixed(1)}%</Badge>
            </div>
          </Card>

          {/* Meal Cards */}
          <div className="grid gap-4 md:grid-cols-2">
            {plan.meals.map((meal) => (
              <MealCard
                key={meal.id}
                meal={meal}
                currency={profile.currency}
                busy={busy}
                onReplace={handleReplace}
                onPortionChange={handlePortionChange}
                onToggleLock={handleToggleLock}
                onMarkConsumed={handleMarkConsumed}
                onRemove={plan.meals.length > 1 ? handleRemoveMeal : undefined}
                onViewRecipe={setSelectedRecipe}
              />
            ))}
          </div>

          {/* Explainability Section */}
          <ExplainabilityPanel plan={plan} />
        </>
      )}

      {/* Custom Meal Modal */}
      <Modal open={customOpen} onClose={() => setCustomOpen(false)} title="Add Custom Meal to Today's Plan">
        <form onSubmit={handleAddCustomMeal} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Meal Slot</label>
            <Select value={customSlotKey} onChange={(e) => setCustomSlotKey(e.target.value)}>
              {profile.meal_slots
                .filter((s) => s.is_enabled)
                .map((s) => (
                  <option key={s.slot_key} value={s.slot_key}>
                    {s.display_name}
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Recipe</label>
            <Select
              value={String(customRecipeId)}
              onChange={(e) => setCustomRecipeId(Number(e.target.value))}
            >
              {recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.nutrition?.calories_per_serving.toFixed(0)} kcal, ₹
                  {r.nutrition?.estimated_cost_per_serving_inr.toFixed(0)})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Servings</label>
            <Input
              type="number"
              step="0.25"
              min="0.25"
              max="5"
              value={customServings}
              onChange={(e) => setCustomServings(Number(e.target.value))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCustomOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Add to Schedule
            </Button>
          </div>
        </form>
      </Modal>

      <RecipeDetailModal
        recipe={selectedRecipe}
        open={Boolean(selectedRecipe)}
        onClose={() => setSelectedRecipe(null)}
        currency={profile.currency}
        slots={profile.meal_slots}
        activeDailyPlanId={plan?.id}
        onRecipeUpdated={loadPlan}
        onAddedToPlan={loadPlan}
      />
    </div>
  );
}
