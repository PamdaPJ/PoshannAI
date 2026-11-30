import { Sparkles, CheckCircle2, AlertTriangle, Package } from "lucide-react";
import type { MealPlan } from "@/lib/types";
import { Badge, Card, ProgressBar } from "./ui";

export function ExplainabilityPanel({ plan }: { plan: MealPlan }) {
  const exp = plan.explanation_json;
  if (!exp || !exp.headline) return null;

  const weights = exp.weights_used || {
    nutrition: 0.45,
    budget: 0.2,
    taste: 0.2,
    variety: 0.1,
    practicality: 0.05,
  };

  const components = [
    {
      label: "Nutrition (N)",
      score: plan.nutrition_score,
      weight: weights.nutrition ?? 0.45,
      color: "bg-emerald-600",
      reason: exp.nutrition_reasoning,
    },
    {
      label: "Budget (B)",
      score: plan.budget_score,
      weight: weights.budget ?? 0.2,
      color: "bg-sky-600",
      reason: exp.budget_reasoning,
    },
    {
      label: "Taste (T)",
      score: plan.taste_score,
      weight: weights.taste ?? 0.2,
      color: "bg-amber-500",
      reason: exp.taste_reasoning,
    },
    {
      label: "Variety (V)",
      score: plan.variety_score,
      weight: weights.variety ?? 0.1,
      color: "bg-violet-600",
      reason: exp.variety_reasoning,
    },
    {
      label: "Practicality (P)",
      score: plan.practicality_score,
      weight: weights.practicality ?? 0.05,
      color: "bg-teal-600",
      reason: exp.practicality_reasoning,
    },
  ];

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eceae0] pb-4 dark:border-[#253129]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-brand-700 dark:text-brand-400" />
            <h3 className="text-base font-semibold text-[#1c1917] dark:text-[#ecebe4]">
              Why PoshannAI selected this plan
            </h3>
          </div>
          <p className="text-sm font-medium text-brand-800 dark:text-brand-300">{exp.headline}</p>
          <p className="text-xs text-[#6b675f] dark:text-[#9ca39b]">{exp.summary}</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-2 text-right dark:border-brand-800/60 dark:bg-brand-950/40">
            <div className="text-[11px] font-medium text-brand-800 dark:text-brand-300">
              Utility Score (U)
            </div>
            <div className="text-xl font-bold tabular-nums text-brand-900 dark:text-brand-200">
              {(plan.utility_score * 100).toFixed(1)}%
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-5">
        {components.map((c) => (
          <div
            key={c.label}
            className="rounded-lg border border-[#eceae0] bg-[#faf9f5] p-3 dark:border-[#253129] dark:bg-[#111613]"
          >
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-[#1c1917] dark:text-[#ecebe4]">{c.label}</span>
              <span className="tabular-nums text-[#6b675f] dark:text-[#9ca39b]">
                w={(c.weight * 100).toFixed(0)}%
              </span>
            </div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="text-lg font-bold tabular-nums text-[#1c1917] dark:text-[#ecebe4]">
                {(c.score * 100).toFixed(0)}
                <span className="text-xs font-normal text-[#6b675f]">/100</span>
              </span>
            </div>
            <ProgressBar value={c.score * 100} max={100} colorClass={c.color} />
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {components.map((c) => (
          <div key={c.label} className="flex items-start gap-2 text-xs text-[#44403c] dark:text-[#c7c5bc]">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-700 dark:text-brand-400" />
            <div>
              <span className="font-semibold text-[#1c1917] dark:text-[#ecebe4]">{c.label}: </span>
              {c.reason}
            </div>
          </div>
        ))}
      </div>

      {(exp.pantry_utilized?.length > 0 || exp.compromises?.length > 0) && (
        <div className="mt-4 flex flex-wrap gap-3 border-t border-[#eceae0] pt-3 dark:border-[#253129]">
          {exp.pantry_utilized?.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Package className="h-3.5 w-3.5 text-brand-700 dark:text-brand-400" />
              <span className="font-medium text-[#44403c] dark:text-[#c7c5bc]">Pantry matched:</span>
              {exp.pantry_utilized.map((item) => (
                <Badge key={item} variant="green">
                  {item}
                </Badge>
              ))}
            </div>
          )}
          {exp.compromises?.length > 0 && (
            <div className="w-full space-y-1 rounded-lg bg-amber-50/70 p-2.5 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" />
                Trade-offs & Compromises
              </div>
              {exp.compromises.map((comp, idx) => (
                <p key={idx}>• {comp}</p>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
