import { useEffect, useState } from "react";
import { Save, Star, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { Ingredient, MealRating, MealSlot, UserProfile } from "@/lib/types";
import { AlertBox, Badge, Button, Card, Input, Select } from "@/components/ui";

const COMMON_ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "egg",
  "gluten",
  "soy",
  "fish",
  "shellfish",
  "sesame",
  "mustard",
];
const CUISINES = ["North Indian", "South Indian", "West Indian", "East Indian", "Pan-Indian"];

export function PreferencesPage({
  profile,
  onProfileUpdated,
}: {
  profile: UserProfile;
  onProfileUpdated: (u: UserProfile) => void;
}) {
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [ratings, setRatings] = useState<MealRating[]>([]);

  const [dietPattern, setDietPattern] = useState(
    profile.dietary_restriction?.dietary_pattern || "vegetarian"
  );
  const [customExcl, setCustomExcl] = useState(
    (profile.dietary_restriction?.custom_exclusions_json || []).join(", ")
  );
  const [relaxedBudget, setRelaxedBudget] = useState(
    profile.dietary_restriction?.relaxed_budget || false
  );
  const [allergies, setAllergies] = useState<string[]>(
    profile.allergies.map((a) => a.allergen_name)
  );
  const [newAllergy, setNewAllergy] = useState("");

  const [favIngs, setFavIngs] = useState<number[]>(
    profile.food_preference?.favourite_ingredient_ids_json || []
  );
  const [dislikedIngs, setDislikedIngs] = useState<number[]>(
    profile.food_preference?.disliked_ingredient_ids_json || []
  );
  const [cuisines, setCuisines] = useState<string[]>(
    profile.food_preference?.preferred_cuisines_json || []
  );
  const [spiceLevel, setSpiceLevel] = useState(profile.food_preference?.spice_level || "medium");
  const [prepPref, setPrepPref] = useState(profile.food_preference?.prep_preference || "balanced");

  // Utility weights (stored as 0..100 percentages in UI)
  const [wN, setWN] = useState(Math.round((profile.utility_weights?.w_nutrition ?? 0.45) * 100));
  const [wB, setWB] = useState(Math.round((profile.utility_weights?.w_budget ?? 0.2) * 100));
  const [wT, setWT] = useState(Math.round((profile.utility_weights?.w_taste ?? 0.2) * 100));
  const [wV, setWV] = useState(Math.round((profile.utility_weights?.w_variety ?? 0.1) * 100));
  const [wP, setWP] = useState(Math.round((profile.utility_weights?.w_practicality ?? 0.05) * 100));

  const [slots, setSlots] = useState<MealSlot[]>(profile.meal_slots || []);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadAux = async () => {
    const [ings, rats] = await Promise.all([api.getIngredients(), api.getRatings()]);
    setIngredients(ings);
    setRatings(rats);
  };

  useEffect(() => {
    loadAux();
  }, []);

  const weightsSum = wN + wB + wT + wV + wP;

  const toggleItem = <T,>(arr: T[], val: T, setter: (v: T[]) => void) => {
    setter(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
  };

  const handleSavePreferences = async () => {
    setErr(null);
    setMsg(null);
    if (weightsSum !== 100) {
      setErr(`Utility weights must sum to 100% (currently ${weightsSum}%).`);
      return;
    }
    const enabledCount = slots.filter((s) => s.is_enabled).length;
    if (enabledCount < 3 || enabledCount > 6) {
      setErr("Between 3 and 6 meal slots must be enabled.");
      return;
    }

    setSaving(true);
    try {
      await api.updateMealSlots(slots);
      const updated = await api.updateProfile({
        dietary_restriction: {
          dietary_pattern: dietPattern,
          custom_exclusions_json: customExcl
            .split(",")
            .map((x) => x.trim().toLowerCase())
            .filter(Boolean),
          relaxed_budget: relaxedBudget,
        },
        allergies,
        food_preference: {
          favourite_ingredient_ids_json: favIngs,
          disliked_ingredient_ids_json: dislikedIngs,
          preferred_cuisines_json: cuisines,
          preferred_categories_json: profile.food_preference?.preferred_categories_json || [],
          spice_level: spiceLevel,
          prep_preference: prepPref,
        },
        utility_weights: {
          w_nutrition: Number((wN / 100).toFixed(2)),
          w_budget: Number((wB / 100).toFixed(2)),
          w_taste: Number((wT / 100).toFixed(2)),
          w_variety: Number((wV / 100).toFixed(2)),
          w_practicality: Number((wP / 100).toFixed(2)),
        },
      });
      onProfileUpdated(updated);
      setMsg("Preferences, allergy filters, meal slots, and utility weights saved to database.");
    } catch (e: unknown) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleEditRating = async (r: MealRating, newStars: number) => {
    await api.editRating(r.id, {
      recipe_id: r.recipe_id,
      rating: newStars,
      feedback: r.feedback || undefined,
      was_consumed: r.was_consumed,
    });
    loadAux();
  };

  const handleDeleteRating = async (id: number) => {
    await api.deleteRating(id);
    loadAux();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Preferences & Optimizer Weights</h1>
          <p className="text-sm text-[#6b675f] dark:text-[#9ca39b]">
            Configure hard dietary/allergy rules, food tastes, meal slots, and how the agent weighs competing objectives.
          </p>
        </div>
        <Button onClick={handleSavePreferences} disabled={saving}>
          <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save All Preferences"}
        </Button>
      </div>

      {msg && <AlertBox variant="success">{msg}</AlertBox>}
      {err && <AlertBox variant="error">{err}</AlertBox>}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Dietary & Allergies */}
        <Card className="p-5 space-y-4">
          <h2 className="text-base font-semibold">Dietary Classification & Allergies</h2>
          <div>
            <label className="mb-1 block text-xs font-medium">Dietary Pattern</label>
            <Select
              value={dietPattern}
              onChange={(e) =>
                setDietPattern(
                  e.target.value as "vegetarian" | "vegan" | "eggetarian" | "non_vegetarian" | "jain_friendly"
                )
              }
            >
              <option value="vegetarian">Vegetarian</option>
              <option value="vegan">Vegan</option>
              <option value="eggetarian">Eggetarian</option>
              <option value="non_vegetarian">Non-Vegetarian</option>
              <option value="jain_friendly">Jain-friendly</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              Custom Dietary Exclusions (comma-separated keywords, e.g. mushroom, brinjal)
            </label>
            <Input value={customExcl} onChange={(e) => setCustomExcl(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={relaxedBudget}
              onChange={(e) => setRelaxedBudget(e.target.checked)}
              className="h-4 w-4 accent-brand-700"
            />
            Allow relaxed budget (soft penalty instead of hard cap when nutrition requires)
          </label>

          <div className="space-y-2 border-t border-[#eceae0] pt-3 dark:border-[#253129]">
            <label className="block text-xs font-medium">
              Registered Allergens (Hard-excluded by backend optimizer)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_ALLERGENS.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleItem(allergies, a, setAllergies)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                    allergies.includes(a)
                      ? "border-red-500 bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300"
                      : "border-[#dcd8cc] dark:border-[#2e3d33]"
                  }`}
                >
                  {a.replace("_", " ")}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="Custom allergen"
                value={newAllergy}
                onChange={(e) => setNewAllergy(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const n = newAllergy.trim().toLowerCase();
                  if (n && !allergies.includes(n)) setAllergies([...allergies, n]);
                  setNewAllergy("");
                }}
              >
                Add
              </Button>
            </div>
          </div>
        </Card>

        {/* Utility Weights */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Utility Function Weights</h2>
            <Badge variant={weightsSum === 100 ? "green" : "red"}>Sum: {weightsSum}%</Badge>
          </div>
          <p className="text-xs text-[#6b675f]">
            U = wN·Nutrition + wB·Budget + wT·Taste + wV·Variety + wP·Practicality (must total 100%).
          </p>

          {[
            { label: "Nutrition (wN)", val: wN, set: setWN },
            { label: "Budget (wB)", val: wB, set: setWB },
            { label: "Taste (wT)", val: wT, set: setWT },
            { label: "Variety (wV)", val: wV, set: setWV },
            { label: "Practicality (wP)", val: wP, set: setWP },
          ].map((w) => (
            <div key={w.label} className="space-y-1">
              <div className="flex justify-between text-xs font-medium">
                <span>{w.label}</span>
                <span className="tabular-nums">{w.val}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={80}
                step={5}
                value={w.val}
                onChange={(e) => w.set(Number(e.target.value))}
                className="w-full accent-brand-700"
              />
            </div>
          ))}
        </Card>

        {/* Cuisines, Spice & Ingredient Affinity */}
        <Card className="p-5 space-y-4">
          <h2 className="text-base font-semibold">Cuisine & Ingredient Preferences</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Spice Preference</label>
              <Select
                value={spiceLevel}
                onChange={(e) => setSpiceLevel(e.target.value as "mild" | "medium" | "spicy")}
              >
                <option value="mild">Mild</option>
                <option value="medium">Medium</option>
                <option value="spicy">Spicy</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Preparation Style</label>
              <Select
                value={prepPref}
                onChange={(e) => setPrepPref(e.target.value as "quick" | "balanced" | "traditional")}
              >
                <option value="quick">Quick (&lt;20 mins)</option>
                <option value="balanced">Balanced</option>
                <option value="traditional">Traditional</option>
              </Select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium">Preferred Indian Cuisines</label>
            <div className="flex flex-wrap gap-1.5">
              {CUISINES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => toggleItem(cuisines, c, setCuisines)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                    cuisines.includes(c)
                      ? "border-brand-600 bg-brand-50 text-brand-800 dark:bg-brand-950/60 dark:text-brand-300"
                      : "border-[#dcd8cc] dark:border-[#2e3d33]"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Favourite Ingredients</label>
              <div className="h-36 overflow-y-auto rounded-lg border border-[#dcd8cc] p-2 text-xs space-y-1 dark:border-[#2e3d33]">
                {ingredients.slice(0, 35).map((ing) => (
                  <label key={ing.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={favIngs.includes(ing.id)}
                      onChange={() => toggleItem(favIngs, ing.id, setFavIngs)}
                      className="accent-brand-700"
                    />
                    <span className="truncate">{ing.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Disliked Ingredients</label>
              <div className="h-36 overflow-y-auto rounded-lg border border-[#dcd8cc] p-2 text-xs space-y-1 dark:border-[#2e3d33]">
                {ingredients.slice(0, 35).map((ing) => (
                  <label key={ing.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={dislikedIngs.includes(ing.id)}
                      onChange={() => toggleItem(dislikedIngs, ing.id, setDislikedIngs)}
                      className="accent-red-600"
                    />
                    <span className="truncate">{ing.name}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </Card>

        {/* Meal Slots (3-6) */}
        <Card className="p-5 space-y-4">
          <h2 className="text-base font-semibold">Meal Slots (Choose 3 to 6 & Customize Names)</h2>
          <div className="space-y-2.5">
            {slots.map((slot, idx) => (
              <div key={slot.slot_key} className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={slot.is_enabled}
                  onChange={(e) =>
                    setSlots((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, is_enabled: e.target.checked } : s))
                    )
                  }
                  className="h-4 w-4 accent-brand-700"
                />
                <Input
                  value={slot.display_name}
                  onChange={(e) =>
                    setSlots((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, display_name: e.target.value } : s))
                    )
                  }
                />
                <span className="w-20 shrink-0 text-right text-[11px] text-[#6b675f]">
                  {slot.slot_key}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Learned Taste Feedback List */}
      <Card className="p-5 space-y-3">
        <h2 className="text-base font-semibold">Learned Taste Ratings ({ratings.length})</h2>
        <p className="text-xs text-[#6b675f]">
          Ratings feed into a recency-weighted moving average that adjusts future Taste Utility (T) scores.
        </p>
        {ratings.length === 0 ? (
          <p className="text-xs text-[#6b675f]">No recipe ratings yet. Rate dishes from the Recipe Library!</p>
        ) : (
          <div className="divide-y divide-[#eceae0] dark:divide-[#253129]">
            {ratings.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <div>
                  <p className="font-semibold">{r.recipe_name}</p>
                  {r.feedback && <p className="text-[#6b675f]">{r.feedback}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button key={star} onClick={() => handleEditRating(r, star)}>
                        <Star
                          className={`h-4 w-4 ${
                            star <= r.rating ? "fill-amber-400 text-amber-500" : "text-[#d6d0c0]"
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => handleDeleteRating(r.id)}
                    className="text-[#8c887e] hover:text-red-600"
                    title="Delete rating"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
