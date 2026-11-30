import { useEffect, useState } from "react";
import { CalendarRange, Lock, RefreshCw, Sparkles, Unlock } from "lucide-react";
import { api, ApiError, formatCurrency } from "@/lib/api";
import type { MealPlan, PlannedMeal, Recipe, UserProfile } from "@/lib/types";
import { ExplainabilityPanel } from "@/components/ExplainabilityPanel";
import { RecipeDetailModal } from "@/components/RecipeDetailModal";
import { AlertBox, Badge, Button, Card, Select } from "@/components/ui";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function WeeklyPlannerPage({ profile }: { profile: UserProfile }) {
  const [plan, setPlan] = useState<MealPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [seedOffset, setSeedOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);

  const loadWeekly = async () => {
    setLoading(true);
    try {
      const data = await api.getActivePlan("weekly");
      setPlan(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWeekly();
  }, []);

  const handleGenerateWeek = async (regen = false) => {
    setBusy(true);
    setError(null);
    const nextSeed = regen ? seedOffset + 1 : 0;
    if (regen) setSeedOffset(nextSeed);
    try {
      const data = await api.generateWeeklyPlan({ respect_locks: true, seed_offset: nextSeed });
      setPlan(data);
      setToast("7-day Monday–Sunday schedule optimized for variety, budget, and nutrition.");
    } catch (err) {
      if (err instanceof ApiError && typeof err.detail === "object" && err.detail) {
        const det = err.detail as { message?: string };
        setError(det.message || err.message);
      } else {
        setError((err as Error).message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRegenDay = async (dayIndex: number) => {
    if (!plan) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.regenerateWeeklyDay(plan.id, dayIndex);
      setPlan(res);
      setToast(`Regenerated ${DAYS[dayIndex]} while preserving locked meals and weekly variety.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleLockDay = async (dayIndex: number, lockState: boolean) => {
    if (!plan) return;
    setBusy(true);
    try {
      const res = await api.lockWeeklyDay(plan.id, dayIndex, lockState);
      setPlan(res);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleLockMeal = async (meal: PlannedMeal) => {
    setBusy(true);
    try {
      const res = await api.toggleLockMeal(meal.id);
      setPlan(res);
    } finally {
      setBusy(false);
    }
  };

  const handleReplaceMeal = async (meal: PlannedMeal) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.replaceMeal(meal.id, { reoptimize_rest: false });
      setPlan(res);
      setToast(`Replaced ${meal.day_name} ${meal.slot_name} cleanly.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handlePortionChange = async (meal: PlannedMeal, servings: number) => {
    setBusy(true);
    try {
      const res = await api.adjustPortion(meal.id, servings);
      setPlan(res);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Weekly Planner (Mon–Sun)</h1>
          <p className="text-sm text-[#6b675f] dark:text-[#9ca39b]">
            Balances daily nutrition, {formatCurrency(profile.weekly_budget_inr, profile.currency)} weekly budget,
            meal variety, and ingredient reuse.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {plan && (
            <Button variant="secondary" onClick={() => handleGenerateWeek(true)} disabled={busy}>
              <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
              Regenerate Unlocked
            </Button>
          )}
          <Button onClick={() => handleGenerateWeek(false)} disabled={busy}>
            <Sparkles className="h-4 w-4" />
            {busy ? "Optimizing 7 Days..." : "Generate Complete Week"}
          </Button>
        </div>
      </div>

      {toast && <AlertBox variant="success">{toast}</AlertBox>}
      {error && <AlertBox variant="error">{error}</AlertBox>}

      {loading ? (
        <Card className="p-10 text-center text-sm text-[#6b675f]">Loading weekly planner...</Card>
      ) : !plan ? (
        <Card className="p-10 text-center">
          <CalendarRange className="mx-auto mb-3 h-10 w-10 text-brand-600" />
          <h2 className="text-base font-semibold">No Active 7-Day Weekly Schedule</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#6b675f]">
            Generate a full Monday–Sunday meal plan with repetition penalties, weekly budget pacing, and locked-day support.
          </p>
          <Button className="mt-4" onClick={() => handleGenerateWeek(false)} disabled={busy}>
            Generate Complete Week
          </Button>
        </Card>
      ) : (
        <>
          {/* Weekly Totals Strip */}
          <Card className="p-4">
            <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-5">
              <div>
                <div className="text-xs text-[#6b675f]">Weekly Avg Calories/day</div>
                <div className="text-lg font-bold tabular-nums">{(plan.total_calories / 7).toFixed(0)} kcal</div>
              </div>
              <div>
                <div className="text-xs text-[#6b675f]">Avg Protein/day</div>
                <div className="text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {(plan.total_protein_g / 7).toFixed(1)} g
                </div>
              </div>
              <div>
                <div className="text-xs text-[#6b675f]">Total Weekly Cost</div>
                <div className="text-lg font-bold tabular-nums">
                  {formatCurrency(plan.total_cost_inr, profile.currency)}{" "}
                  <span className="text-xs font-normal text-[#6b675f]">
                    / {formatCurrency(profile.weekly_budget_inr, profile.currency)}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-xs text-[#6b675f]">Unique Recipes</div>
                <div className="text-lg font-bold tabular-nums">
                  {new Set(plan.meals.map((m) => m.recipe_id)).size} dishes
                </div>
              </div>
              <div>
                <div className="text-xs text-[#6b675f]">Weekly Utility</div>
                <div className="text-lg font-bold tabular-nums text-brand-700 dark:text-brand-400">
                  {(plan.utility_score * 100).toFixed(1)}%
                </div>
              </div>
            </div>
          </Card>

          {/* 7-Day Grid */}
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {DAYS.map((dayName, dayIdx) => {
              const dayMeals = plan.meals.filter((m) => m.day_index === dayIdx);
              const dayCals = dayMeals.reduce((s, m) => s + m.calories, 0);
              const dayPro = dayMeals.reduce((s, m) => s + m.protein_g, 0);
              const dayCost = dayMeals.reduce((s, m) => s + m.cost_inr, 0);
              const allLocked = dayMeals.length > 0 && dayMeals.every((m) => m.is_locked);

              return (
                <Card key={dayName} className="flex flex-col overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[#eceae0] bg-[#faf9f5] px-4 py-3 dark:border-[#253129] dark:bg-[#121814]">
                    <div>
                      <h3 className="text-sm font-bold">{dayName}</h3>
                      <p className="text-[11px] tabular-nums text-[#6b675f]">
                        {dayCals.toFixed(0)} kcal • {dayPro.toFixed(0)}g P • {formatCurrency(dayCost, profile.currency)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => handleLockDay(dayIdx, !allLocked)}
                        title={allLocked ? "Unlock entire day" : "Lock entire day"}
                      >
                        {allLocked ? <Lock className="h-3.5 w-3.5 text-amber-600" /> : <Unlock className="h-3.5 w-3.5" />}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || allLocked}
                        onClick={() => handleRegenDay(dayIdx)}
                      >
                        <RefreshCw className="h-3 w-3" /> Day
                      </Button>
                    </div>
                  </div>

                  <div className="divide-y divide-[#eceae0] p-3 dark:divide-[#253129]">
                    {dayMeals.map((m) => (
                      <div key={m.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-brand-700 dark:text-brand-400">
                                {m.slot_name}
                              </span>
                              {m.is_locked && <Badge variant="amber">Locked</Badge>}
                            </div>
                            <button
                              onClick={() => m.recipe && setSelectedRecipe(m.recipe)}
                              className="truncate text-left text-xs font-semibold hover:text-brand-700 hover:underline dark:hover:text-brand-400"
                            >
                              {m.recipe?.name}
                            </button>
                          </div>
                          <span className="shrink-0 text-xs font-semibold tabular-nums">
                            {formatCurrency(m.cost_inr, profile.currency)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#6b675f]">
                          <span className="tabular-nums">
                            {m.calories.toFixed(0)} kcal • {m.protein_g.toFixed(1)}g P
                          </span>
                          <div className="flex items-center gap-1">
                            <Select
                              className="h-6 w-16 px-1 text-[11px]"
                              value={String(m.servings)}
                              disabled={busy}
                              onChange={(e) => handlePortionChange(m, parseFloat(e.target.value))}
                            >
                              {[0.5, 0.75, 1.0, 1.25, 1.5, 2.0].map((v) => (
                                <option key={v} value={String(v)}>
                                  {v}x
                                </option>
                              ))}
                            </Select>
                            <button
                              onClick={() => handleToggleLockMeal(m)}
                              disabled={busy}
                              className="rounded p-1 hover:bg-[#f1efe7] dark:hover:bg-[#232f27]"
                              title={m.is_locked ? "Unlock meal" : "Lock meal"}
                            >
                              {m.is_locked ? (
                                <Lock className="h-3 w-3 text-amber-600" />
                              ) : (
                                <Unlock className="h-3 w-3" />
                              )}
                            </button>
                            <button
                              onClick={() => handleReplaceMeal(m)}
                              disabled={busy || m.is_locked}
                              className="rounded p-1 hover:bg-[#f1efe7] disabled:opacity-40 dark:hover:bg-[#232f27]"
                              title="Replace this meal"
                            >
                              <RefreshCw className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>

          <ExplainabilityPanel plan={plan} />
        </>
      )}

      <RecipeDetailModal
        recipe={selectedRecipe}
        open={Boolean(selectedRecipe)}
        onClose={() => setSelectedRecipe(null)}
        currency={profile.currency}
        slots={profile.meal_slots}
        onRecipeUpdated={loadWeekly}
      />
    </div>
  );
}
