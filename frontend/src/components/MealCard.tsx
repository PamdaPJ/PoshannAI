import { useState } from "react";
import {
  Check,
  Clock,
  Eye,
  Lock,
  RefreshCw,
  Trash2,
  Unlock,
} from "lucide-react";
import { formatCurrency } from "@/lib/api";
import type { PlannedMeal, Recipe } from "@/lib/types";
import { RecipeImage } from "./RecipeImage";
import { Badge, Button, Card, Select } from "./ui";

const SERVING_CHOICES = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

export function MealCard({
  meal,
  currency = "INR",
  busy = false,
  onReplace,
  onPortionChange,
  onToggleLock,
  onMarkConsumed,
  onRemove,
  onViewRecipe,
}: {
  meal: PlannedMeal;
  currency?: "INR" | "USD";
  busy?: boolean;
  onReplace: (meal: PlannedMeal, reoptimizeRest: boolean) => void;
  onPortionChange: (meal: PlannedMeal, servings: number) => void;
  onToggleLock: (meal: PlannedMeal) => void;
  onMarkConsumed: (meal: PlannedMeal) => void;
  onRemove?: (meal: PlannedMeal) => void;
  onViewRecipe: (recipe: Recipe) => void;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const recipe = meal.recipe;

  return (
    <Card className="flex flex-col justify-between overflow-hidden transition-shadow hover:shadow-md">
      <div>
        <div className="flex items-center justify-between border-b border-[#eceae0] bg-[#faf9f5] px-4 py-2.5 dark:border-[#253129] dark:bg-[#121814]">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-800 dark:text-brand-300">
              {meal.slot_name}
            </span>
            {meal.is_locked && (
              <Badge variant="amber">
                <Lock className="h-3 w-3" /> Locked
              </Badge>
            )}
            {meal.is_consumed && (
              <Badge variant="green">
                <Check className="h-3 w-3" /> Eaten
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => onToggleLock(meal)}
              disabled={busy}
              title={meal.is_locked ? "Unlock meal" : "Lock meal during regeneration"}
              className="rounded-md p-1.5 text-[#6b675f] hover:bg-[#eae6da] dark:text-[#9ca39b] dark:hover:bg-[#232f27]"
            >
              {meal.is_locked ? <Lock className="h-3.5 w-3.5 text-amber-600" /> : <Unlock className="h-3.5 w-3.5" />}
            </button>
            {onRemove && (
              <button
                onClick={() => onRemove(meal)}
                disabled={busy}
                title="Remove meal from slot"
                className="rounded-md p-1.5 text-[#6b675f] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex gap-3">
            <div className="w-28 shrink-0">
              <RecipeImage
                imageKey={recipe?.image_key}
                name={recipe?.name || meal.slot_name}
                className="h-20 w-28"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h4
                className="cursor-pointer truncate text-sm font-semibold text-[#1c1917] hover:text-brand-700 dark:text-[#ecebe4] dark:hover:text-brand-400"
                onClick={() => recipe && onViewRecipe(recipe)}
                title={recipe?.name}
              >
                {recipe?.name || "Planned Meal"}
              </h4>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6b675f] dark:text-[#9ca39b]">
                <span>{recipe?.cuisine}</span>
                <span>•</span>
                <span className="inline-flex items-center gap-0.5">
                  <Clock className="h-3 w-3" /> {meal.prep_time_mins + (recipe?.cook_time_mins || 0)}m
                </span>
                <span>•</span>
                <span>{recipe?.serving_label}</span>
              </div>
              <div className="flex flex-wrap gap-1 pt-0.5">
                {recipe?.is_jain_friendly && <Badge variant="green">Jain</Badge>}
                {recipe?.dietary_tags_json?.includes("vegan") && <Badge variant="green">Vegan</Badge>}
                {recipe?.nutrition?.verification_status === "ifct_verified" ? (
                  <Badge variant="neutral">IFCT Verified</Badge>
                ) : (
                  <Badge variant="amber">Est. Nutrition</Badge>
                )}
              </div>
            </div>
          </div>

          {/* Macro & Cost Strip */}
          <div className="grid grid-cols-5 gap-1.5 rounded-lg bg-[#faf9f5] p-2.5 text-center dark:bg-[#111613]">
            <div>
              <div className="text-[10px] text-[#6b675f] dark:text-[#9ca39b]">Calories</div>
              <div className="text-xs font-bold tabular-nums">{meal.calories.toFixed(0)}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#6b675f] dark:text-[#9ca39b]">Protein</div>
              <div className="text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {meal.protein_g.toFixed(1)}g
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#6b675f] dark:text-[#9ca39b]">Carbs</div>
              <div className="text-xs font-bold tabular-nums">{meal.carbs_g.toFixed(1)}g</div>
            </div>
            <div>
              <div className="text-[10px] text-[#6b675f] dark:text-[#9ca39b]">Fat</div>
              <div className="text-xs font-bold tabular-nums">{meal.fat_g.toFixed(1)}g</div>
            </div>
            <div>
              <div className="text-[10px] text-[#6b675f] dark:text-[#9ca39b]">Est. Cost</div>
              <div className="text-xs font-bold tabular-nums text-brand-800 dark:text-brand-300">
                {formatCurrency(meal.cost_inr, currency)}
              </div>
            </div>
          </div>

          {/* Portion & Quick Expand */}
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs text-[#44403c] dark:text-[#c7c5bc]">
              <span>Portion:</span>
              <Select
                className="h-7 w-24 text-xs"
                value={String(meal.servings)}
                disabled={busy}
                onChange={(e) => onPortionChange(meal, parseFloat(e.target.value))}
              >
                {SERVING_CHOICES.map((s) => (
                  <option key={s} value={String(s)}>
                    {s}x serv
                  </option>
                ))}
                {!SERVING_CHOICES.includes(meal.servings) && (
                  <option value={String(meal.servings)}>{meal.servings}x serv</option>
                )}
              </Select>
            </label>

            <button
              onClick={() => setShowDetails((p) => !p)}
              className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-400"
            >
              {showDetails ? "Hide recipe" : "Ingredients & steps"}
            </button>
          </div>

          {showDetails && recipe && (
            <div className="space-y-2 rounded-lg border border-[#eceae0] bg-[#faf9f5] p-3 text-xs dark:border-[#253129] dark:bg-[#111613]">
              <div>
                <p className="font-semibold text-[#1c1917] dark:text-[#ecebe4]">
                  Ingredients (scaled to {meal.servings}x):
                </p>
                <ul className="mt-1 space-y-0.5 text-[#44403c] dark:text-[#c7c5bc]">
                  {recipe.ingredients.map((ri) => (
                    <li key={ri.id} className="flex justify-between">
                      <span>{ri.ingredient_name}</span>
                      <span className="tabular-nums text-[#6b675f]">
                        {(ri.quantity_grams * meal.servings).toFixed(0)}g
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              {recipe.instructions_json?.length > 0 && (
                <div>
                  <p className="font-semibold text-[#1c1917] dark:text-[#ecebe4]">Method:</p>
                  <ol className="mt-1 list-decimal pl-4 space-y-0.5 text-[#44403c] dark:text-[#c7c5bc]">
                    {recipe.instructions_json.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Action Footer */}
      <div className="flex flex-wrap items-center gap-2 border-t border-[#eceae0] bg-[#faf9f5]/70 px-4 py-2.5 dark:border-[#253129] dark:bg-[#121814]">
        <Button
          variant="outline"
          size="sm"
          disabled={busy || meal.is_locked}
          onClick={() => onReplace(meal, false)}
          title={meal.is_locked ? "Unlock to replace" : "Intelligently replace considering remaining nutrition & budget"}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Replace
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy || meal.is_locked}
          onClick={() => onReplace(meal, true)}
          title="Replace this meal and re-optimize unlocked slots together"
        >
          Re-fit Day
        </Button>
        <div className="ml-auto flex items-center gap-1.5">
          {recipe && (
            <Button variant="ghost" size="sm" onClick={() => onViewRecipe(recipe)}>
              <Eye className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            variant={meal.is_consumed ? "secondary" : "primary"}
            size="sm"
            disabled={busy || meal.is_consumed}
            onClick={() => onMarkConsumed(meal)}
          >
            <Check className="h-3.5 w-3.5" />
            {meal.is_consumed ? "Eaten" : "Mark Eaten"}
          </Button>
        </div>
      </div>
    </Card>
  );
}
