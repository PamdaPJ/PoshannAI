import { useEffect, useState } from "react";
import { Download, Plus, Printer, RefreshCw, ShoppingCart, Trash2 } from "lucide-react";
import { api, formatCurrency } from "@/lib/api";
import type { ShoppingList, ShoppingListItem, UserProfile } from "@/lib/types";
import { AlertBox, Badge, Button, Card, Input } from "@/components/ui";

export function GroceryPlannerPage({ profile }: { profile: UserProfile }) {
  const [scope, setScope] = useState<"weekly" | "daily">("weekly");
  const [list, setList] = useState<ShoppingList | null>(null);
  const [loading, setLoading] = useState(true);
  const [manualName, setManualName] = useState("");
  const [manualCategory, setManualCategory] = useState("Other");
  const [manualQty, setManualQty] = useState(250);
  const [manualCost, setManualCost] = useState(40);
  const [error, setError] = useState<string | null>(null);

  const loadList = async (s: "daily" | "weekly") => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getGrocery(s);
      setList(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadList(scope);
  }, [scope]);

  const handleSync = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.syncGrocery(scope);
      setList(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleItem = async (item: ShoppingListItem) => {
    await api.toggleGroceryItem(item.id);
    if (!list) return;
    setList({
      ...list,
      items: list.items.map((x) => (x.id === item.id ? { ...x, is_purchased: !x.is_purchased } : x)),
    });
  };

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!list || !manualName.trim()) return;
    const updated = await api.addManualGroceryItem(list.id, {
      ingredient_name: manualName,
      category: manualCategory,
      to_buy_grams: manualQty,
      estimated_cost_inr: manualCost,
    });
    setList(updated);
    setManualName("");
  };

  const handleDelete = async (id: number) => {
    await api.deleteGroceryItem(id);
    loadList(scope);
  };

  const grouped = (list?.items || []).reduce<Record<string, ShoppingListItem[]>>((acc, item) => {
    (acc[item.category] = acc[item.category] || []).push(item);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Smart Grocery Planner</h1>
          <p className="text-sm text-[#6b675f] dark:text-[#9ca39b]">
            Aggregates repeated plan ingredients and automatically deducts usable pantry stock.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant={scope === "weekly" ? "primary" : "outline"} onClick={() => setScope("weekly")}>
            Weekly Plan List
          </Button>
          <Button variant={scope === "daily" ? "primary" : "outline"} onClick={() => setScope("daily")}>
            Daily Plan List
          </Button>
          <Button variant="secondary" onClick={handleSync}>
            <RefreshCw className="h-4 w-4" /> Sync with Pantry
          </Button>
          {list && (
            <>
              <a href={`/api/grocery/${list.id}/csv`} download>
                <Button variant="outline">
                  <Download className="h-4 w-4" /> CSV
                </Button>
              </a>
              <Button variant="outline" onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print
              </Button>
            </>
          )}
        </div>
      </div>

      {error && <AlertBox variant="warning">{error}</AlertBox>}

      {loading ? (
        <Card className="p-10 text-center text-sm text-[#6b675f]">Calculating grocery requirements...</Card>
      ) : !list ? (
        <Card className="p-10 text-center">
          <ShoppingCart className="mx-auto mb-3 h-10 w-10 text-[#8c887e]" />
          <h2 className="text-base font-semibold">No Active {scope} Meal Plan Found</h2>
          <p className="mt-1 text-xs text-[#6b675f]">
            Generate a {scope} meal plan first so PoshannAI can aggregate ingredients and deduct your pantry stock.
          </p>
        </Card>
      ) : (
        <>
          <Card className="p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold">{list.title}</h2>
              <p className="text-xs text-[#6b675f]">
                {list.items.filter((i) => i.is_purchased).length} / {list.items.length} items purchased •{" "}
                {list.items.filter((i) => i.to_buy_grams === 0).length} fully covered by pantry
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs text-[#6b675f]">Estimated Purchase Cost (after pantry deduction)</div>
              <div className="text-xl font-bold tabular-nums text-brand-800 dark:text-brand-300">
                {formatCurrency(list.total_estimated_cost_inr, profile.currency)}
              </div>
            </div>
          </Card>

          {/* Add manual item */}
          <Card className="no-print p-4">
            <form onSubmit={handleAddManual} className="grid gap-2 sm:grid-cols-5">
              <Input
                className="sm:col-span-2"
                placeholder="Add extra item (e.g. Coriander, Tea leaves)"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
              />
              <Input
                placeholder="Category"
                value={manualCategory}
                onChange={(e) => setManualCategory(e.target.value)}
              />
              <Input
                type="number"
                placeholder="Grams/ml"
                value={manualQty}
                onChange={(e) => setManualQty(Number(e.target.value))}
              />
              <div className="flex gap-2">
                <Input
                  type="number"
                  placeholder="INR"
                  value={manualCost}
                  onChange={(e) => setManualCost(Number(e.target.value))}
                />
                <Button type="submit">
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </form>
          </Card>

          <div className="space-y-4">
            {Object.entries(grouped).map(([cat, items]) => (
              <Card key={cat} className="overflow-hidden">
                <div className="border-b border-[#eceae0] bg-[#faf9f5] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-brand-800 dark:border-[#253129] dark:bg-[#121814] dark:text-brand-300">
                  {cat} ({items.length})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#eceae0] text-[#6b675f] dark:border-[#253129]">
                      <tr>
                        <th className="px-4 py-2">Done</th>
                        <th className="px-3 py-2">Ingredient</th>
                        <th className="px-3 py-2">Required</th>
                        <th className="px-3 py-2">In Pantry</th>
                        <th className="px-3 py-2">To Buy</th>
                        <th className="px-3 py-2">Est. Cost</th>
                        <th className="no-print px-3 py-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eceae0] dark:divide-[#253129]">
                      {items.map((item) => (
                        <tr key={item.id} className={item.is_purchased ? "opacity-55 line-through" : ""}>
                          <td className="px-4 py-2.5">
                            <input
                              type="checkbox"
                              checked={item.is_purchased}
                              onChange={() => handleToggleItem(item)}
                              className="h-4 w-4 rounded border-[#dad6ca] accent-brand-700"
                            />
                          </td>
                          <td className="px-3 py-2.5 font-medium">
                            {item.ingredient_name}{" "}
                            {item.is_manual && <Badge variant="blue">Manual</Badge>}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums">{item.required_grams.toFixed(0)}g</td>
                          <td className="px-3 py-2.5 tabular-nums text-emerald-700 dark:text-emerald-400">
                            {item.pantry_grams.toFixed(0)}g
                          </td>
                          <td className="px-3 py-2.5 font-semibold tabular-nums">
                            {item.to_buy_grams > 0 ? (
                              `${item.to_buy_grams.toFixed(0)}g`
                            ) : (
                              <Badge variant="green">Covered</Badge>
                            )}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums">
                            {formatCurrency(item.estimated_cost_inr, profile.currency)}
                          </td>
                          <td className="no-print px-3 py-2.5 text-right">
                            <button
                              onClick={() => handleDelete(item.id)}
                              className="text-[#8c887e] hover:text-red-600"
                              title="Remove item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
