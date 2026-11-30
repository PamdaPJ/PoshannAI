import { useEffect, useState } from "react";
import { Clock, Heart, Plus, Search, Trash2, UtensilsCrossed } from "lucide-react";
import { api, formatCurrency } from "@/lib/api";
import type { Ingredient, MealPlan, Recipe, UserProfile } from "@/lib/types";
import { RecipeDetailModal } from "@/components/RecipeDetailModal";
import { RecipeImage } from "@/components/RecipeImage";
import { AlertBox, Badge, Button, Card, Input, Modal, Select } from "@/components/ui";

export function RecipeLibraryPage({ profile }: { profile: UserProfile }) {
  const [tab, setTab] = useState<"recipes" | "ingredients">("recipes");
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [activeDailyPlan, setActiveDailyPlan] = useState<MealPlan | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [cuisine, setCuisine] = useState("all");
  const [dietaryClass, setDietaryClass] = useState("all");
  const [maxCalories, setMaxCalories] = useState("");
  const [minProtein, setMinProtein] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [maxPrep, setMaxPrep] = useState("");
  const [excludeAllergen, setExcludeAllergen] = useState("");
  const [ingredientId, setIngredientId] = useState("all");
  const [favouritesOnly, setFavouritesOnly] = useState(false);

  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [createRecipeOpen, setCreateRecipeOpen] = useState(false);
  const [createIngOpen, setCreateIngOpen] = useState(false);
  const [editingPrices, setEditingPrices] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  // New recipe form state
  const [rName, setRName] = useState("");
  const [rDesc, setRDesc] = useState("");
  const [rCat, setRCat] = useState("lunch");
  const [rCuisine, setRCuisine] = useState("North Indian");
  const [rPrep, setRPrep] = useState(10);
  const [rCook, setRCook] = useState(15);
  const [rPrimary, setRPrimary] = useState("Mixed");
  const [rSteps, setRSteps] = useState("Prepare ingredients.\nCook with spices and serve warm.");
  const [rIngRows, setRIngRows] = useState<Array<{ ingredient_id: number; quantity_grams: number }>>([]);

  // New ingredient form state
  const [iName, setIName] = useState("");
  const [iCat, setICat] = useState("Vegetables");
  const [iCal, setICal] = useState(50);
  const [iPro, setIPro] = useState(2);
  const [iCarb, setICarb] = useState(8);
  const [iFat, setIFat] = useState(0.5);
  const [iFib, setIFib] = useState(2.5);
  const [iPrice, setIPrice] = useState(8);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [recs, ings, dp] = await Promise.all([
        api.getRecipes({
          search,
          meal_category: category,
          cuisine,
          dietary_class: dietaryClass,
          max_calories: maxCalories ? Number(maxCalories) : undefined,
          min_protein: minProtein ? Number(minProtein) : undefined,
          max_price: maxPrice ? Number(maxPrice) : undefined,
          max_prep_time: maxPrep ? Number(maxPrep) : undefined,
          exclude_allergen: excludeAllergen,
          ingredient_id: ingredientId !== "all" ? Number(ingredientId) : undefined,
          favourites_only: favouritesOnly,
        }),
        api.getIngredients(),
        api.getActivePlan("daily"),
      ]);
      setRecipes(recs);
      setIngredients(ings);
      setActiveDailyPlan(dp);
      if (ings.length > 0 && rIngRows.length === 0) {
        setRIngRows([{ ingredient_id: ings[0].id, quantity_grams: 100 }]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [category, cuisine, dietaryClass, favouritesOnly, ingredientId]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadAll();
  };

  const handleSavePrice = async (ing: Ingredient) => {
    const val = parseFloat(editingPrices[ing.id] ?? "");
    if (isNaN(val) || val < 0) return;
    await api.updateIngredient(ing.id, { price_per_100g_inr: val });
    setMsg(`Updated price for ${ing.name} and recalculated all affected recipe costs.`);
    loadAll();
  };

  const handleCreateRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rName.trim() || rIngRows.length === 0) return;
    await api.createRecipe({
      name: rName,
      description: rDesc || "Custom Indian recipe",
      meal_category: rCat,
      eligible_slots: rCat === "snack" ? ["morning_snack", "evening_snack"] : [rCat],
      cuisine: rCuisine,
      servings: 1.0,
      serving_label: "1 serving",
      cooking_yield_factor: 1.0,
      prep_time_mins: rPrep,
      cook_time_mins: rCook,
      difficulty: "easy",
      spice_level: "medium",
      equipment: ["stovetop"],
      primary_ingredient: rPrimary,
      food_group: "Custom Balanced",
      instructions: rSteps.split("\n").filter((s) => s.trim()),
      image_key: "thali",
      ingredients: rIngRows.map((row) => ({
        ingredient_id: row.ingredient_id,
        quantity_grams: row.quantity_grams,
        display_quantity: `${row.quantity_grams}g`,
      })),
    });
    setCreateRecipeOpen(false);
    setRName("");
    setRDesc("");
    setMsg("Custom recipe created with auto-calculated nutrition and cost!");
    loadAll();
  };

  const handleCreateIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!iName.trim()) return;
    await api.createIngredient({
      name: iName,
      category: iCat,
      calories_per_100g: iCal,
      protein_per_100g: iPro,
      carbs_per_100g: iCarb,
      fat_per_100g: iFat,
      fibre_per_100g: iFib,
      price_per_100g_inr: iPrice,
      allergens: [],
      dietary_class: "vegetarian",
      is_jain_friendly: true,
    });
    setCreateIngOpen(false);
    setIName("");
    setMsg("Ingredient added to database.");
    loadAll();
  };

  const handleDeleteCustomRecipe = async (id: number) => {
    await api.deleteRecipe(id);
    setMsg("Custom recipe deleted.");
    loadAll();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Recipe & Ingredient Library</h1>
          <p className="text-sm text-[#6b675f] dark:text-[#9ca39b]">
            Explore {recipes.length} Indian recipes calculated from IFCT-referenced & estimated ingredient data.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant={tab === "recipes" ? "primary" : "outline"}
            onClick={() => setTab("recipes")}
          >
            Recipes ({recipes.length})
          </Button>
          <Button
            variant={tab === "ingredients" ? "primary" : "outline"}
            onClick={() => setTab("ingredients")}
          >
            Ingredients & Prices ({ingredients.length})
          </Button>
          {tab === "recipes" ? (
            <Button variant="secondary" onClick={() => setCreateRecipeOpen(true)}>
              <Plus className="h-4 w-4" /> New Recipe
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => setCreateIngOpen(true)}>
              <Plus className="h-4 w-4" /> New Ingredient
            </Button>
          )}
        </div>
      </div>

      {msg && <AlertBox variant="success">{msg}</AlertBox>}

      {tab === "recipes" ? (
        <>
          {/* Filter Bar */}
          <Card className="p-4">
            <form onSubmit={handleSearchSubmit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative lg:col-span-2">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#8c887e]" />
                <Input
                  className="pl-9"
                  placeholder="Search dish, ingredient, cuisine..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="all">All Categories</option>
                <option value="breakfast">Breakfast</option>
                <option value="snack">Snacks</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
              </Select>
              <Select value={cuisine} onChange={(e) => setCuisine(e.target.value)}>
                <option value="all">All Cuisines</option>
                <option value="North Indian">North Indian</option>
                <option value="South Indian">South Indian</option>
                <option value="West Indian">West Indian</option>
                <option value="East Indian">East Indian</option>
                <option value="Pan-Indian">Pan-Indian</option>
              </Select>
              <Select value={dietaryClass} onChange={(e) => setDietaryClass(e.target.value)}>
                <option value="all">All Dietary Types</option>
                <option value="vegetarian">Vegetarian</option>
                <option value="vegan">Vegan</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="non_vegetarian">Non-Vegetarian</option>
                <option value="jain_friendly">Jain-friendly</option>
              </Select>

              <Input
                type="number"
                placeholder="Max kcal/serving"
                value={maxCalories}
                onChange={(e) => setMaxCalories(e.target.value)}
              />
              <Input
                type="number"
                placeholder="Min protein (g)"
                value={minProtein}
                onChange={(e) => setMinProtein(e.target.value)}
              />
              <Input
                type="number"
                placeholder="Max price (INR)"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
              />
              <Input
                type="number"
                placeholder="Max prep (mins)"
                value={maxPrep}
                onChange={(e) => setMaxPrep(e.target.value)}
              />
              <Select value={ingredientId} onChange={(e) => setIngredientId(e.target.value)}>
                <option value="all">Filter by Ingredient</option>
                {ingredients.map((i) => (
                  <option key={i.id} value={String(i.id)}>
                    {i.name}
                  </option>
                ))}
              </Select>

              <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-5">
                <Input
                  className="max-w-xs"
                  placeholder="Exclude allergens (e.g. peanut, dairy)"
                  value={excludeAllergen}
                  onChange={(e) => setExcludeAllergen(e.target.value)}
                />
                <Button
                  type="button"
                  variant={favouritesOnly ? "primary" : "outline"}
                  size="sm"
                  onClick={() => setFavouritesOnly((p) => !p)}
                >
                  <Heart className="h-3.5 w-3.5" /> Favourites Only
                </Button>
                <Button type="submit" size="sm">
                  Apply Filters
                </Button>
              </div>
            </form>
          </Card>

          {loading ? (
            <Card className="p-8 text-center text-sm text-[#6b675f]">Loading recipes...</Card>
          ) : recipes.length === 0 ? (
            <Card className="p-8 text-center">
              <UtensilsCrossed className="mx-auto mb-2 h-8 w-8 text-[#8c887e]" />
              <p className="text-sm font-medium">No recipes matched those filters.</p>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recipes.map((r) => (
                <Card
                  key={r.id}
                  className="flex flex-col justify-between overflow-hidden transition-shadow hover:shadow-md"
                >
                  <div className="p-4 space-y-3">
                    <div className="relative">
                      <RecipeImage imageKey={r.image_key} name={r.name} className="h-32 w-full" />
                      <button
                        onClick={async () => {
                          await api.toggleFavourite(r.id);
                          loadAll();
                        }}
                        className="absolute right-2 top-2 rounded-full bg-white/90 p-1.5 shadow-sm"
                        title="Toggle favourite"
                      >
                        <Heart
                          className={`h-4 w-4 ${r.is_favourite ? "fill-red-500 text-red-500" : "text-[#6b675f]"}`}
                        />
                      </button>
                    </div>
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3
                          className="cursor-pointer text-sm font-semibold hover:text-brand-700 dark:hover:text-brand-400"
                          onClick={() => setSelectedRecipe(r)}
                        >
                          {r.name}
                        </h3>
                        {r.is_custom && (
                          <button
                            onClick={() => handleDeleteCustomRecipe(r.id)}
                            className="text-red-500 hover:text-red-700"
                            title="Delete custom recipe"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-[#6b675f] dark:text-[#9ca39b]">
                        {r.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      <Badge variant="green">{r.cuisine}</Badge>
                      <Badge variant="neutral">{r.meal_category}</Badge>
                      {r.is_jain_friendly && <Badge variant="green">Jain</Badge>}
                      {r.dietary_tags_json.includes("vegan") && <Badge variant="green">Vegan</Badge>}
                    </div>

                    {r.nutrition && (
                      <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#faf9f5] p-2 text-center text-xs dark:bg-[#111613]">
                        <div>
                          <div className="text-[10px] text-[#6b675f]">Kcal</div>
                          <div className="font-bold tabular-nums">{r.nutrition.calories_per_serving.toFixed(0)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[#6b675f]">Protein</div>
                          <div className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {r.nutrition.protein_per_serving.toFixed(1)}g
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[#6b675f]">Prep</div>
                          <div className="font-bold tabular-nums">
                            <Clock className="mr-0.5 inline h-3 w-3" />
                            {r.prep_time_mins}m
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[#6b675f]">Est. Cost</div>
                          <div className="font-bold tabular-nums text-brand-800 dark:text-brand-300">
                            {formatCurrency(r.nutrition.estimated_cost_per_serving_inr, profile.currency)}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="border-t border-[#eceae0] px-4 py-2.5 dark:border-[#253129]">
                    <Button variant="outline" size="sm" className="w-full" onClick={() => setSelectedRecipe(r)}>
                      View Details, Rate & Add
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : (
        /* Ingredients & Editable Prices Tab */
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#eceae0] bg-[#faf9f5] text-[#6b675f] dark:border-[#253129] dark:bg-[#121814]">
              <tr>
                <th className="px-4 py-3 font-semibold">Ingredient</th>
                <th className="px-3 py-3 font-semibold">Category</th>
                <th className="px-3 py-3 font-semibold">Per 100g Macros</th>
                <th className="px-3 py-3 font-semibold">Source & Status</th>
                <th className="px-4 py-3 font-semibold">Price / 100g (INR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eceae0] dark:divide-[#253129]">
              {ingredients.map((ing) => (
                <tr key={ing.id}>
                  <td className="px-4 py-2.5 font-medium">{ing.name}</td>
                  <td className="px-3 py-2.5 text-[#6b675f]">{ing.category}</td>
                  <td className="px-3 py-2.5 tabular-nums">
                    {ing.calories_per_100g} kcal • {ing.protein_per_100g}g P • {ing.carbs_per_100g}g C •{" "}
                    {ing.fat_per_100g}g F
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge variant={ing.verification_status === "ifct_verified" ? "green" : "amber"}>
                      {ing.data_source} ({ing.verification_status})
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="number"
                        step="0.5"
                        className="h-7 w-20 text-xs"
                        value={editingPrices[ing.id] ?? String(ing.price?.price_per_100g_inr ?? 10)}
                        onChange={(e) =>
                          setEditingPrices((prev) => ({ ...prev, [ing.id]: e.target.value }))
                        }
                      />
                      <Button size="sm" variant="outline" onClick={() => handleSavePrice(ing)}>
                        Save
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <RecipeDetailModal
        recipe={selectedRecipe}
        open={Boolean(selectedRecipe)}
        onClose={() => setSelectedRecipe(null)}
        currency={profile.currency}
        slots={profile.meal_slots}
        activeDailyPlanId={activeDailyPlan?.id}
        onRecipeUpdated={loadAll}
        onAddedToPlan={loadAll}
      />

      {/* Create Custom Recipe Modal */}
      <Modal open={createRecipeOpen} onClose={() => setCreateRecipeOpen(false)} title="Create Custom Recipe">
        <form onSubmit={handleCreateRecipe} className="space-y-3">
          <Input placeholder="Recipe Name" value={rName} onChange={(e) => setRName(e.target.value)} required />
          <Input placeholder="Short description" value={rDesc} onChange={(e) => setRDesc(e.target.value)} required />
          <div className="grid grid-cols-2 gap-3">
            <Select value={rCat} onChange={(e) => setRCat(e.target.value)}>
              <option value="breakfast">Breakfast</option>
              <option value="snack">Snack</option>
              <option value="lunch">Lunch</option>
              <option value="dinner">Dinner</option>
            </Select>
            <Select value={rCuisine} onChange={(e) => setRCuisine(e.target.value)}>
              <option value="North Indian">North Indian</option>
              <option value="South Indian">South Indian</option>
              <option value="West Indian">West Indian</option>
              <option value="East Indian">East Indian</option>
              <option value="Pan-Indian">Pan-Indian</option>
            </Select>
            <Input type="number" placeholder="Prep mins" value={rPrep} onChange={(e) => setRPrep(Number(e.target.value))} />
            <Input type="number" placeholder="Cook mins" value={rCook} onChange={(e) => setRCook(Number(e.target.value))} />
          </div>
          <Input
            placeholder="Primary ingredient (e.g. Paneer)"
            value={rPrimary}
            onChange={(e) => setRPrimary(e.target.value)}
          />
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Ingredients (auto-calculates nutrition & cost)</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  ingredients[0] &&
                  setRIngRows((p) => [...p, { ingredient_id: ingredients[0].id, quantity_grams: 50 }])
                }
              >
                + Ingredient
              </Button>
            </div>
            {rIngRows.map((row, idx) => (
              <div key={idx} className="flex gap-2">
                <Select
                  value={String(row.ingredient_id)}
                  onChange={(e) =>
                    setRIngRows((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, ingredient_id: Number(e.target.value) } : x))
                    )
                  }
                >
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </Select>
                <Input
                  type="number"
                  className="w-28"
                  value={row.quantity_grams}
                  onChange={(e) =>
                    setRIngRows((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, quantity_grams: Number(e.target.value) } : x))
                    )
                  }
                />
              </div>
            ))}
          </div>
          <textarea
            className="w-full rounded-lg border border-[#dad6ca] bg-white p-2.5 text-xs dark:border-[#2e3d33] dark:bg-[#111613]"
            rows={3}
            value={rSteps}
            onChange={(e) => setRSteps(e.target.value)}
            placeholder="Cooking steps (one per line)"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateRecipeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Recipe</Button>
          </div>
        </form>
      </Modal>

      {/* Create Ingredient Modal */}
      <Modal open={createIngOpen} onClose={() => setCreateIngOpen(false)} title="Add Custom Ingredient">
        <form onSubmit={handleCreateIngredient} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Ingredient Name" value={iName} onChange={(e) => setIName(e.target.value)} required />
            <Input placeholder="Category" value={iCat} onChange={(e) => setICat(e.target.value)} required />
            <div>
              <label className="text-[11px] text-[#6b675f]">Calories / 100g</label>
              <Input type="number" value={iCal} onChange={(e) => setICal(Number(e.target.value))} />
            </div>
            <div>
              <label className="text-[11px] text-[#6b675f]">Protein / 100g</label>
              <Input type="number" step="0.1" value={iPro} onChange={(e) => setIPro(Number(e.target.value))} />
            </div>
            <div>
              <label className="text-[11px] text-[#6b675f]">Carbs / 100g</label>
              <Input type="number" step="0.1" value={iCarb} onChange={(e) => setICarb(Number(e.target.value))} />
            </div>
            <div>
              <label className="text-[11px] text-[#6b675f]">Fat / 100g</label>
              <Input type="number" step="0.1" value={iFat} onChange={(e) => setIFat(Number(e.target.value))} />
            </div>
            <div>
              <label className="text-[11px] text-[#6b675f]">Fibre / 100g</label>
              <Input type="number" step="0.1" value={iFib} onChange={(e) => setIFib(Number(e.target.value))} />
            </div>
            <div>
              <label className="text-[11px] text-[#6b675f]">Est. Price / 100g (INR)</label>
              <Input type="number" step="0.5" value={iPrice} onChange={(e) => setIPrice(Number(e.target.value))} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateIngOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Add Ingredient</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
