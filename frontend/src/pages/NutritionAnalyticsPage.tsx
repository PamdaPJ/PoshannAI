import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, formatCurrency } from "@/lib/api";
import type { AnalyticsDashboard, UserProfile } from "@/lib/types";
import { AlertBox, Badge, Card, ProgressBar } from "@/components/ui";

const COLORS = ["#15803d", "#0284c7", "#d97706", "#7c3aed", "#0d9488", "#e11d48"];

function StatusBadge({ status }: { status?: "below" | "within" | "above" }) {
  if (!status) return null;
  if (status === "within") return <Badge variant="green">Within Range</Badge>;
  if (status === "below") return <Badge variant="amber">Below Target</Badge>;
  return <Badge variant="red">Above Range</Badge>;
}

export function NutritionAnalyticsPage({ profile }: { profile: UserProfile }) {
  const [data, setData] = useState<AnalyticsDashboard | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getAnalytics()
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <Card className="p-10 text-center text-sm text-[#6b675f]">Calculating nutrition analytics...</Card>;
  }
  if (!data) return null;

  const macroDistData = [
    { name: "Protein (kcal)", value: Math.round(data.planned_daily.protein_g * 4) },
    { name: "Carbs (kcal)", value: Math.round(data.planned_daily.carbs_g * 4) },
    { name: "Fat (kcal)", value: Math.round(data.planned_daily.fat_g * 9) },
  ].filter((d) => d.value > 0);

  const budgetAllocData = data.meal_wise.map((m) => ({
    name: m.slot_name,
    cost: m.cost_inr,
    calories: m.calories,
    protein: m.protein_g,
    carbs: m.carbs_g,
    fat: m.fat_g,
  }));

  const plannedVsConsumed = [
    {
      metric: "Calories",
      Target: data.targets.calories,
      Planned: data.planned_daily.calories,
      Consumed: data.consumed_today.calories,
    },
    {
      metric: "Protein (g)",
      Target: data.targets.protein_g,
      Planned: data.planned_daily.protein_g,
      Consumed: data.consumed_today.protein_g,
    },
    {
      metric: "Carbs (g)",
      Target: data.targets.carbs_g,
      Planned: data.planned_daily.carbs_g,
      Consumed: data.consumed_today.carbs_g,
    },
    {
      metric: "Fat (g)",
      Target: data.targets.fat_g,
      Planned: data.planned_daily.fat_g,
      Consumed: data.consumed_today.fat_g,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Nutrition & Budget Analytics</h1>
        <p className="text-sm text-[#6b675f] dark:text-[#9ca39b]">
          Live metrics computed from your active daily/weekly schedules and logged meal consumption.
        </p>
      </div>

      {data.planned_daily.calories === 0 && (
        <AlertBox variant="info" title="No Daily Plan Active Yet">
          Generate a plan in <strong>My Meal Plan</strong> or <strong>Weekly Planner</strong> to populate all charts with live calculations.
        </AlertBox>
      )}

      {/* Daily Progress & Range Status Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { key: "calories", label: "Calories", unit: "kcal", planned: data.planned_daily.calories, target: data.targets.calories, eaten: data.consumed_today.calories },
          { key: "protein_g", label: "Protein", unit: "g", planned: data.planned_daily.protein_g, target: data.targets.protein_g, eaten: data.consumed_today.protein_g },
          { key: "carbs_g", label: "Carbs", unit: "g", planned: data.planned_daily.carbs_g, target: data.targets.carbs_g, eaten: data.consumed_today.carbs_g },
          { key: "fat_g", label: "Fat", unit: "g", planned: data.planned_daily.fat_g, target: data.targets.fat_g, eaten: data.consumed_today.fat_g },
          { key: "fibre_g", label: "Fibre", unit: "g", planned: data.planned_daily.fibre_g, target: data.targets.fibre_g, eaten: data.consumed_today.fibre_g },
        ].map((item) => (
          <Card key={item.key} className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#6b675f]">{item.label}</span>
              <StatusBadge status={data.statuses[item.key]} />
            </div>
            <div className="text-lg font-bold tabular-nums">
              {item.planned.toFixed(0)}{" "}
              <span className="text-xs font-normal text-[#6b675f]">
                / {item.target.toFixed(0)} {item.unit}
              </span>
            </div>
            <ProgressBar value={item.planned} max={item.target} />
            <div className="text-[11px] text-[#6b675f]">
              Consumed today: <strong className="tabular-nums">{item.eaten.toFixed(1)} {item.unit}</strong>
            </div>
          </Card>
        ))}
      </div>

      {/* Budget Summary Strip */}
      <Card className="p-4">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <div className="text-xs text-[#6b675f]">Planned Daily Spend</div>
            <div className="text-xl font-bold tabular-nums">
              {formatCurrency(data.budget.planned_daily_inr, profile.currency)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#6b675f]">Remaining Daily Budget</div>
            <div className="text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatCurrency(data.budget.remaining_daily_inr, profile.currency)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#6b675f]">Estimated Weekly Spend</div>
            <div className="text-xl font-bold tabular-nums">
              {formatCurrency(data.budget.estimated_weekly_inr, profile.currency)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#6b675f]">Average Daily Spend</div>
            <div className="text-xl font-bold tabular-nums">
              {formatCurrency(data.budget.avg_daily_spending_inr, profile.currency)}
            </div>
          </div>
        </div>
      </Card>

      {/* Charts Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Planned vs Consumed vs Target */}
        <Card className="p-5">
          <h3 className="mb-4 text-sm font-semibold">Target vs Planned vs Actually Consumed</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={plannedVsConsumed}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="metric" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Target" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Planned" fill="#15803d" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Consumed" fill="#d97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Macronutrient Calorie Share */}
        <Card className="p-5">
          <h3 className="mb-4 text-sm font-semibold">Macronutrient Energy Split</h3>
          <div className="h-64 w-full">
            {macroDistData.length === 0 ? (
              <p className="pt-24 text-center text-xs text-[#6b675f]">No active plan data</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={macroDistData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={86}
                    label
                  >
                    {macroDistData.map((entry, idx) => (
                      <Cell key={entry.name} fill={COLORS[idx % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        {/* Meal-wise Nutrient Distribution */}
        <Card className="p-5">
          <h3 className="mb-4 text-sm font-semibold">Meal-Wise Calorie & Cost Allocation</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={budgetAllocData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="left" dataKey="calories" name="Calories (kcal)" fill="#15803d" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="right" dataKey="cost" name="Est. Cost (INR)" fill="#0284c7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Weekly Nutrition Trends */}
        <Card className="p-5">
          <h3 className="mb-4 text-sm font-semibold">Weekly Calorie & Protein Trends (Mon–Sun)</h3>
          <div className="h-64 w-full">
            {data.weekly_trends.length === 0 ? (
              <p className="pt-24 text-center text-xs text-[#6b675f]">
                Generate a Weekly Plan to view 7-day nutrition trends.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.weekly_trends}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line yAxisId="left" type="monotone" dataKey="calories" name="Calories" stroke="#15803d" strokeWidth={2} />
                  <Line yAxisId="left" type="monotone" dataKey="target_calories" name="Target kcal" stroke="#94a3b8" strokeDasharray="4 4" />
                  <Line yAxisId="right" type="monotone" dataKey="protein_g" name="Protein (g)" stroke="#d97706" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      {/* Variety Visualization */}
      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Recipe & Cuisine Variety</h3>
          <Badge variant="green">
            {data.variety.unique_recipes} unique dishes across {data.variety.total_meals} planned slots
          </Badge>
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.variety.by_cuisine} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Meals" fill="#16a34a" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.variety.by_food_group} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Meals" fill="#0284c7" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </Card>
    </div>
  );
}
