import { useEffect, useState } from "react";
import { Calendar, CheckCircle2, History, Trash2 } from "lucide-react";
import { api, formatCurrency } from "@/lib/api";
import type { ConsumedMeal, MealHistoryEvent, MealPlan, UserProfile } from "@/lib/types";
import { Badge, Card } from "@/components/ui";

export function MealHistoryPage({ profile }: { profile: UserProfile }) {
  const [plans, setPlans] = useState<MealPlan[]>([]);
  const [consumed, setConsumed] = useState<ConsumedMeal[]>([]);
  const [events, setEvents] = useState<MealHistoryEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"plans" | "consumed" | "audit">("plans");

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getHistory();
      setPlans(res.plans);
      setConsumed(res.consumed_meals);
      setEvents(res.events);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const totalConsumedCals = consumed.reduce((s, c) => s + c.calories, 0);
  const totalConsumedCost = consumed.reduce((s, c) => s + c.cost_inr, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Meal History & Consumption Log</h1>
          <p className="text-sm text-[#6b675f] dark:text-[#9ca39b]">
            Review past daily & weekly plans, actual consumed intake, meal replacements, and portion edits.
          </p>
        </div>
        <div className="flex gap-2">
          {(
            [
              { id: "plans", label: `Past Plans (${plans.length})` },
              { id: "consumed", label: `Consumed Log (${consumed.length})` },
              { id: "audit", label: `Activity Trail (${events.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.id
                  ? "bg-brand-700 text-white"
                  : "border border-[#dcd8cc] bg-white hover:bg-[#f4f2eb] dark:border-[#2e3d33] dark:bg-[#171f1a]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <div className="text-xs text-[#6b675f]">Generated Plans Saved</div>
          <div className="text-2xl font-bold tabular-nums">{plans.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[#6b675f]">Total Logged Consumed Calories</div>
          <div className="text-2xl font-bold tabular-nums">{totalConsumedCals.toFixed(0)} kcal</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[#6b675f]">Estimated Spend on Consumed Meals</div>
          <div className="text-2xl font-bold tabular-nums text-brand-800 dark:text-brand-300">
            {formatCurrency(totalConsumedCost, profile.currency)}
          </div>
        </Card>
      </div>

      {loading ? (
        <Card className="p-8 text-center text-sm text-[#6b675f]">Loading history...</Card>
      ) : tab === "plans" ? (
        plans.length === 0 ? (
          <Card className="p-8 text-center text-sm text-[#6b675f]">No generated plans yet.</Card>
        ) : (
          <div className="space-y-3">
            {plans.map((p) => (
              <Card key={p.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-brand-700" />
                    <span className="text-sm font-semibold">{p.title}</span>
                    <Badge variant={p.status === "active" ? "green" : "neutral"}>{p.status}</Badge>
                    <Badge variant="blue">{p.plan_type}</Badge>
                  </div>
                  <div className="text-xs font-semibold tabular-nums">
                    {p.total_calories.toFixed(0)} kcal • {p.total_protein_g.toFixed(1)}g P •{" "}
                    {formatCurrency(p.total_cost_inr, profile.currency)} • Utility {(p.utility_score * 100).toFixed(1)}%
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px] text-[#6b675f]">
                  {p.meals.slice(0, 7).map((m) => (
                    <span key={m.id} className="rounded bg-[#f4f2eb] px-2 py-0.5 dark:bg-[#232f27]">
                      {m.day_index > 0 || p.plan_type === "weekly" ? `${m.day_name.slice(0, 3)} ` : ""}
                      {m.slot_name}: {m.recipe?.name} ({m.servings}x)
                    </span>
                  ))}
                  {p.meals.length > 7 && <span>+{p.meals.length - 7} more meals</span>}
                </div>
              </Card>
            ))}
          </div>
        )
      ) : tab === "consumed" ? (
        consumed.length === 0 ? (
          <Card className="p-8 text-center text-sm text-[#6b675f]">
            No meals marked as eaten yet. Click "Mark Eaten" on any planned meal card.
          </Card>
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#eceae0] bg-[#faf9f5] text-[#6b675f] dark:border-[#253129] dark:bg-[#121814]">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Slot</th>
                  <th className="px-3 py-2.5">Recipe</th>
                  <th className="px-3 py-2.5">Servings</th>
                  <th className="px-3 py-2.5">Nutrition</th>
                  <th className="px-3 py-2.5">Est. Cost</th>
                  <th className="px-3 py-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceae0] dark:divide-[#253129]">
                {consumed.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2.5 tabular-nums">{c.consumed_date}</td>
                    <td className="px-3 py-2.5">{c.slot_name}</td>
                    <td className="px-3 py-2.5 font-medium">{c.recipe_name}</td>
                    <td className="px-3 py-2.5 tabular-nums">{c.servings}x</td>
                    <td className="px-3 py-2.5 tabular-nums">
                      {c.calories.toFixed(0)} kcal • {c.protein_g.toFixed(1)}g P
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">{formatCurrency(c.cost_inr, profile.currency)}</td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        onClick={async () => {
                          await api.deleteConsumed(c.id);
                          load();
                        }}
                        className="text-[#8c887e] hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      ) : (
        <Card className="divide-y divide-[#eceae0] dark:divide-[#253129]">
          {events.map((ev) => (
            <div key={ev.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
              <div className="flex items-center gap-2.5">
                {ev.event_type === "meal_consumed" ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <History className="h-4 w-4 text-brand-700" />
                )}
                <div>
                  <p className="font-medium">{ev.summary}</p>
                  <p className="text-[11px] text-[#6b675f]">{ev.event_type.replace("_", " ")}</p>
                </div>
              </div>
              <span className="shrink-0 tabular-nums text-[#6b675f]">
                {new Date(ev.created_at).toLocaleString()}
              </span>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
