import { useEffect, useState } from "react";
import { AlertTriangle, Package, Plus, Trash2 } from "lucide-react";
import { api, formatCurrency } from "@/lib/api";
import type { Ingredient, PantryItem, UserProfile } from "@/lib/types";
import { AlertBox, Badge, Button, Card, Input, Select } from "@/components/ui";

export function PantryPage({ profile }: { profile: UserProfile }) {
  const [items, setItems] = useState<PantryItem[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [loading, setLoading] = useState(true);

  const [ingId, setIngId] = useState<number>(0);
  const [qty, setQty] = useState<number>(250);
  const [unit, setUnit] = useState<"g" | "ml" | "pcs">("g");
  const [expiry, setExpiry] = useState("");
  const [price, setPrice] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [pan, ings] = await Promise.all([api.getPantry(), api.getIngredients()]);
      setItems(pan);
      setIngredients(ings);
      if (ings.length > 0 && ingId === 0) setIngId(ings[0].id);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingId) return;
    await api.addPantryItem({
      ingredient_id: ingId,
      quantity: qty,
      unit,
      expiry_date: expiry || null,
      estimated_price_inr: price ? Number(price) : null,
    });
    setExpiry("");
    setPrice("");
    setMsg("Added to pantry. Future meal plans & grocery lists will account for this stock.");
    load();
  };

  const handleAdjustQty = async (item: PantryItem, delta: number) => {
    const next = Math.max(0, item.quantity + delta);
    await api.updatePantryItem(item.id, { quantity: next });
    load();
  };

  const handleDelete = async (id: number) => {
    await api.deletePantryItem(id);
    load();
  };

  const expiringCount = items.filter((i) => i.expiry_status === "expiring_soon").length;
  const expiredCount = items.filter((i) => i.expiry_status === "expired").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Pantry Inventory</h1>
        <p className="text-sm text-[#6b675f] dark:text-[#9ca39b]">
          Available home ingredients are prioritized by the optimizer and automatically deducted from your grocery lists.
        </p>
      </div>

      {msg && <AlertBox variant="success">{msg}</AlertBox>}

      {(expiringCount > 0 || expiredCount > 0) && (
        <AlertBox variant="warning" title="Freshness & Food Safety Notice">
          {expiringCount > 0 && (
            <p>
              • {expiringCount} ingredient(s) expire within 5 days and will be prioritized when generating meals.
            </p>
          )}
          {expiredCount > 0 && (
            <p>
              • {expiredCount} ingredient(s) are past their expiry date and are excluded from meal optimization and grocery deduction. Inspect before use.
            </p>
          )}
        </AlertBox>
      )}

      {/* Add Form */}
      <Card className="p-4">
        <form onSubmit={handleAdd} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs font-medium">Ingredient</label>
            <Select value={String(ingId)} onChange={(e) => setIngId(Number(e.target.value))}>
              {ingredients.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.category})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Quantity</label>
            <Input type="number" step="1" min="1" value={qty} onChange={(e) => setQty(Number(e.target.value))} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Unit</label>
            <Select value={unit} onChange={(e) => setUnit(e.target.value as "g" | "ml" | "pcs")}>
              <option value="g">grams (g)</option>
              <option value="ml">ml</option>
              <option value="pcs">pieces (pcs)</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Expiry Date (opt.)</label>
            <Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="mb-1 block text-xs font-medium">Value ₹ (opt.)</label>
              <Input type="number" placeholder="Auto" value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
            <Button type="submit">
              <Plus className="h-4 w-4" /> Add
            </Button>
          </div>
        </form>
      </Card>

      {loading ? (
        <Card className="p-8 text-center text-sm text-[#6b675f]">Loading pantry...</Card>
      ) : items.length === 0 ? (
        <Card className="p-10 text-center">
          <Package className="mx-auto mb-2 h-8 w-8 text-[#8c887e]" />
          <p className="text-sm font-medium">Your pantry is empty. Add home staples above.</p>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <Card key={item.id} className="p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">{item.ingredient_name}</h3>
                  <p className="text-xs text-[#6b675f]">{item.category}</p>
                </div>
                {item.expiry_status === "expired" ? (
                  <Badge variant="red">
                    <AlertTriangle className="h-3 w-3" /> Expired
                  </Badge>
                ) : item.expiry_status === "expiring_soon" ? (
                  <Badge variant="amber">
                    <AlertTriangle className="h-3 w-3" /> {item.days_until_expiry}d left
                  </Badge>
                ) : item.expiry_date ? (
                  <Badge variant="green">Exp {item.expiry_date}</Badge>
                ) : (
                  <Badge variant="neutral">No expiry</Badge>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-[#eceae0] pt-2.5 text-xs dark:border-[#253129]">
                <div className="font-semibold tabular-nums">
                  {item.quantity} {item.unit}{" "}
                  <span className="font-normal text-[#6b675f]">
                    ({item.estimated_price_inr ? formatCurrency(item.estimated_price_inr, profile.currency) : "est."})
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="outline" onClick={() => handleAdjustQty(item, -50)}>
                    -50
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleAdjustQty(item, 50)}>
                    +50
                  </Button>
                  <button
                    onClick={() => handleDelete(item.id)}
                    className="ml-1 rounded p-1.5 text-[#8c887e] hover:text-red-600"
                    title="Delete item"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
