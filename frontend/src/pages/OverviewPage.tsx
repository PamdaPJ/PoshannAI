import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Flame,
  Package,
  ShoppingCart,
  Sparkles,
  Wallet,
} from "lucide-react";
import { api, formatCurrency } from "@/lib/api";
import type { AnalyticsDashboard, MealPlan, PantryItem, UserProfile } from "@/lib/types";
import { AlertBox, Badge, Button, Card, ProgressBar } from "@/components/ui";

export function OverviewPage({
  profile,
  onPlanGenerated,
}: {
  profile: UserProfile;
  onPlanGenerated: () => void;
}) {
  const [dailyPlan, setDailyPlan] = useState<MealPlan | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsDashboard | null>(null);
  const [pantry, setPantry] = useState<PantryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [dp, ana, pan] = await Promise.all([
        api.getActivePlan("daily"),
        api.getAnalytics(),
        api.getPantry(),
      ]);
      setDailyPlan(dp);
      setAnalytics(ana);
      setPantry(pan);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleQuickGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const plan = await api.generateDailyPlan({ respect_locks: true });
      setDailyPlan(plan);
      const ana = await api.getAnalytics();
      setAnalytics(ana);
      onPlanGenerated();
    } catch (e: unknown) {
      setError((e as Error).message || "Could not generate meal plan.");
    } finally {
      setGenerating(false);
    }
  };

  const expiringItems = pantry.filter((p) => p.expiry_status !== "ok");
  const targets = analytics?.targets || {
    calories: profile.nutrition_target?.calories || 2150,
    protein_g: profile.nutrition_target?.protein_g || 82,
    carbs_g: profile.nutrition_target?.carbs_g || 270,
    fat_g: profile.nutrition_target?.fat_g || 64,
    fibre_g: profile.nutrition_target?.fibre_g || 30,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Welcome back, {profile.name}</h1>
          <p className="text-sm text-[#6b675f] dark:text-[#9ca39b]">
            Utility-optimized Indian diet & meal scheduling tailored to your nutrition, budget, and preferences.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/weekly-planner">
            <Button variant="outline">
              <CalendarRange className="h-4 w-4" /> Weekly Planner
            </Button>
          </Link>
          <Button onClick={handleQuickGenerate} disabled={generating}>
            <Sparkles className="h-4 w-4" />
            {generating ? "Optimizing..." : dailyPlan ? "Regenerate Today's Plan" : "Generate My Meal Plan"}
          </Button>
        </div>
      </div>

      {error && <AlertBox variant="error" title="Optimization Notice">{error}</AlertBox>}

      {profile.safety_warnings?.length > 0 && (
        <AlertBox variant="warning" title="Nutritional Safety Caution">
          {profile.safety_warnings.map((w, i) => (
            <p key={i}>• {w}</p>
          ))}
        </AlertBox>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#6b675f] dark:text-[#9ca39b]">
            <span>Planned Daily Energy</span>
            <Flame className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold tabular-nums">
            {dailyPlan ? `${dailyPlan.total_calories.toFixed(0)} kcal` : "—"}
          </div>
          <ProgressBar value={dailyPlan?.total_calories || 0} max={targets.calories} />
          <div className="flex justify-between text-[11px] text-[#6b675f]">
            <span>Target: {targets.calories.toFixed(0)} kcal</span>
            <span>Eaten: {analytics?.consumed_today.calories.toFixed(0) || 0} kcal</span>
          </div>
        </Card>

        <Card className="p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#6b675f] dark:text-[#9ca39b]">
            <span>Protein Target</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {dailyPlan ? `${dailyPlan.total_protein_g.toFixed(1)} g` : "—"}
          </div>
          <ProgressBar
            value={dailyPlan?.total_protein_g || 0}
            max={targets.protein_g}
            colorClass="bg-emerald-600"
          />
          <div className="flex justify-between text-[11px] text-[#6b675f]">
            <span>Target: {targets.protein_g.toFixed(0)} g</span>
            <span>Eaten: {analytics?.consumed_today.protein_g.toFixed(1) || 0} g</span>
          </div>
        </Card>

        <Card className="p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#6b675f] dark:text-[#9ca39b]">
            <span>Estimated Daily Spend</span>
            <Wallet className="h-4 w-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold tabular-nums">
            {dailyPlan ? formatCurrency(dailyPlan.total_cost_inr, profile.currency) : "—"}
          </div>
          <ProgressBar
            value={dailyPlan?.total_cost_inr || 0}
            max={profile.daily_budget_inr}
            colorClass="bg-sky-600"
          />
          <div className="flex justify-between text-[11px] text-[#6b675f]">
            <span>Budget: {formatCurrency(profile.daily_budget_inr, profile.currency)}/day</span>
            <span>
              Left:{" "}
              {formatCurrency(
                Math.max(0, profile.daily_budget_inr - (dailyPlan?.total_cost_inr || 0)),
                profile.currency
              )}
            </span>
          </div>
        </Card>

        <Card className="p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#6b675f] dark:text-[#9ca39b]">
            <span>Plan Utility Score</span>
            <Sparkles className="h-4 w-4 text-brand-600" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-brand-700 dark:text-brand-400">
            {dailyPlan ? `${(dailyPlan.utility_score * 100).toFixed(1)}%` : "No Plan"}
          </div>
          <ProgressBar value={(dailyPlan?.utility_score || 0) * 100} max={100} />
          <div className="flex justify-between text-[11px] text-[#6b675f]">
            <span>Diet: {profile.dietary_restriction?.dietary_pattern.replace("_", " ")}</span>
            <span>{profile.allergies.length} allergen filters</span>
          </div>
        </Card>
      </div>

      {/* Main Overview Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Active Daily Schedule Preview */}
        <Card className="p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-brand-700 dark:text-brand-400" />
              <h2 className="text-base font-semibold">Today's Meal Schedule</h2>
            </div>
            <Link to="/meal-plan" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline dark:text-brand-400">
              Open Meal Planner <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {loading ? (
            <p className="py-8 text-center text-sm text-[#6b675f]">Loading schedule...</p>
          ) : dailyPlan ? (
            <div className="space-y-2.5">
              {dailyPlan.meals.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#eceae0] bg-[#faf9f5] px-4 py-3 dark:border-[#253129] dark:bg-[#111613]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-700 dark:text-brand-400">
                        {m.slot_name}
                      </span>
                      {m.is_consumed && <Badge variant="green">Eaten</Badge>}
                    </div>
                    <p className="truncate text-sm font-semibold">{m.recipe?.name}</p>
                    <p className="text-xs text-[#6b675f]">
                      {m.servings}x serving • {m.recipe?.cuisine} • {m.prep_time_mins}m prep
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-right text-xs tabular-nums">
                    <div>
                      <div className="font-semibold">{m.calories.toFixed(0)} kcal</div>
                      <div className="text-[#6b675f]">{m.protein_g.toFixed(1)}g P</div>
                    </div>
                    <div className="font-semibold text-brand-800 dark:text-brand-300">
                      {formatCurrency(m.cost_inr, profile.currency)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#dcd8cc] p-8 text-center dark:border-[#2e3d33]">
              <Sparkles className="mx-auto mb-2 h-8 w-8 text-brand-600" />
              <h3 className="text-sm font-semibold">No active daily plan yet</h3>
              <p className="mt-1 text-xs text-[#6b675f]">
                Click <strong>Generate My Meal Plan</strong> to run the OR-Tools CP-SAT optimizer on your profile.
              </p>
              <Button className="mt-4" onClick={handleQuickGenerate} disabled={generating}>
                Generate My Meal Plan
              </Button>
            </div>
          )}
        </Card>

        {/* Right Column: Pantry Alerts & Quick Actions */}
        <div className="space-y-4">
          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-amber-600" />
                <h2 className="text-sm font-semibold">Pantry & Expiry Alerts</h2>
              </div>
              <Link to="/pantry" className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-400">
                Manage
              </Link>
            </div>
            {expiringItems.length === 0 ? (
              <p className="text-xs text-[#6b675f]">
                {pantry.length} pantry staples tracked; no items expiring within 5 days.
              </p>
            ) : (
              <div className="space-y-2">
                {expiringItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs dark:border-amber-900/50 dark:bg-amber-950/30"
                  >
                    <div>
                      <p className="font-semibold text-amber-950 dark:text-amber-200">
                        {item.ingredient_name}
                      </p>
                      <p className="text-[11px] text-amber-800 dark:text-amber-300">
                        {item.quantity} {item.unit} available
                      </p>
                    </div>
                    <Badge variant={item.expiry_status === "expired" ? "red" : "amber"}>
                      <AlertTriangle className="h-3 w-3" />
                      {item.expiry_status === "expired"
                        ? "Expired"
                        : `${item.days_until_expiry}d left`}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold">Quick Links</h2>
            <div className="grid gap-2">
              <Link to="/grocery">
                <Button variant="outline" className="w-full justify-between">
                  <span className="flex items-center gap-2">
                    <ShoppingCart className="h-4 w-4" /> View Smart Grocery List
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
              <Link to="/analytics">
                <Button variant="outline" className="w-full justify-between">
                  <span className="flex items-center gap-2">
                    <Flame className="h-4 w-4" /> Nutrition Analytics
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
            <p className="text-[11px] leading-relaxed text-[#6b675f] dark:text-[#9ca39b]">
              Informational meal-planning guidance only. Consult a registered dietitian or physician for medical nutrition therapy.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
