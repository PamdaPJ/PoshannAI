import { useState } from "react";
import { Calculator, Download, RotateCcw, Save, ShieldAlert, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { UserProfile } from "@/lib/types";
import { AlertBox, Button, Card, Input, Modal, Select } from "@/components/ui";

export function SettingsPage({
  profile,
  theme,
  onToggleTheme,
  onProfileUpdated,
}: {
  profile: UserProfile;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onProfileUpdated: (u: UserProfile) => void;
}) {
  const [name, setName] = useState(profile.name);
  const [age, setAge] = useState(profile.age);
  const [sex, setSex] = useState(profile.sex || "male");
  const [heightCm, setHeightCm] = useState(profile.height_cm);
  const [weightKg, setWeightKg] = useState(profile.weight_kg);
  const [activityLevel, setActivityLevel] = useState(profile.activity_level);
  const [objective, setObjective] = useState(profile.dietary_objective);

  const [dailyBudget, setDailyBudget] = useState(profile.daily_budget_inr);
  const [weeklyBudget, setWeeklyBudget] = useState(profile.weekly_budget_inr);
  const [spendingPref, setSpendingPref] = useState(profile.spending_preference);
  const [maxPrep, setMaxPrep] = useState(profile.max_prep_time_mins);
  const [currency, setCurrency] = useState<"INR" | "USD">(profile.currency);

  const [calories, setCalories] = useState(profile.nutrition_target?.calories ?? 2150);
  const [proteinG, setProteinG] = useState(profile.nutrition_target?.protein_g ?? 82);
  const [carbsG, setCarbsG] = useState(profile.nutrition_target?.carbs_g ?? 270);
  const [fatG, setFatG] = useState(profile.nutrition_target?.fat_g ?? 64);
  const [fibreG, setFibreG] = useState(profile.nutrition_target?.fibre_g ?? 30);
  const [calTol, setCalTol] = useState(profile.nutrition_target?.calorie_tolerance_pct ?? 12);
  const [proTol, setProTol] = useState(profile.nutrition_target?.protein_tolerance_pct ?? 18);

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState<"demo" | "database" | null>(null);

  const handleEstimate = async () => {
    const res = await api.estimateTargets({
      age,
      sex,
      height_cm: heightCm,
      weight_kg: weightKg,
      activity_level: activityLevel,
      dietary_objective: objective,
    });
    setCalories(res.calories);
    setProteinG(res.protein_g);
    setCarbsG(res.carbs_g);
    setFatG(res.fat_g);
    setFibreG(res.fibre_g);
    setMsg(`Estimated via Mifflin-St Jeor (BMR: ${res.bmr} kcal, TDEE: ${res.tdee} kcal). Edit freely before saving.`);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const updated = await api.updateProfile({
        name,
        age,
        sex,
        height_cm: heightCm,
        weight_kg: weightKg,
        activity_level: activityLevel,
        dietary_objective: objective,
        daily_budget_inr: dailyBudget,
        weekly_budget_inr: weeklyBudget,
        spending_preference: spendingPref,
        max_prep_time_mins: maxPrep,
        currency,
        theme,
        nutrition_target: {
          ...(profile.nutrition_target || {}),
          calories,
          protein_g: proteinG,
          carbs_g: carbsG,
          fat_g: fatG,
          fibre_g: fibreG,
          calorie_tolerance_pct: calTol,
          protein_tolerance_pct: proTol,
        },
      });
      onProfileUpdated(updated);
      setMsg("Profile, nutritional targets, and budget settings saved.");
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = async () => {
    const data = await api.exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `poshannai-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmReset = async () => {
    if (confirmResetOpen === "demo") {
      const u = await api.resetDemo();
      onProfileUpdated(u);
      setMsg("Demo profile and starter pantry/ratings restored.");
    } else if (confirmResetOpen === "database") {
      const u = await api.resetDatabase();
      onProfileUpdated(u);
      setMsg("Database reset to clean initial state.");
    }
    setConfirmResetOpen(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settings & Personal Profile</h1>
          <p className="text-sm text-[#6b675f] dark:text-[#9ca39b]">
            Edit personal details, nutritional targets, budget, appearance, and local SQLite persistence.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onToggleTheme}>
            Theme: {theme === "light" ? "Light" : "Dark"}
          </Button>
          <Button variant="outline" onClick={handleExportJson}>
            <Download className="h-4 w-4" /> Export Data
          </Button>
        </div>
      </div>

      {msg && <AlertBox variant="success">{msg}</AlertBox>}

      {profile.safety_warnings?.length > 0 && (
        <AlertBox variant="warning" title="Target Safety Warnings">
          {profile.safety_warnings.map((w, i) => (
            <p key={i}>• {w}</p>
          ))}
        </AlertBox>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-3">
            <h2 className="text-base font-semibold">Personal Details</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Name / Nickname</label>
                <Input value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Age</label>
                <Input type="number" value={age} onChange={(e) => setAge(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Sex (optional)</label>
                <Select value={sex} onChange={(e) => setSex(e.target.value)}>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="prefer_not_to_say">Prefer not to say</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Height (cm)</label>
                <Input type="number" value={heightCm} onChange={(e) => setHeightCm(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Weight (kg)</label>
                <Input type="number" value={weightKg} onChange={(e) => setWeightKg(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Activity Level</label>
                <Select
                  value={activityLevel}
                  onChange={(e) => setActivityLevel(e.target.value as UserProfile["activity_level"])}
                >
                  <option value="sedentary">Sedentary</option>
                  <option value="light">Light</option>
                  <option value="moderate">Moderate</option>
                  <option value="active">Active</option>
                  <option value="very_active">Very Active</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Dietary Objective</label>
                <Select
                  value={objective}
                  onChange={(e) => setObjective(e.target.value as UserProfile["dietary_objective"])}
                >
                  <option value="general_healthy">General Healthy Eating</option>
                  <option value="maintain">Maintain Weight</option>
                  <option value="weight_loss">Weight Loss</option>
                  <option value="weight_gain">Weight Gain</option>
                </Select>
              </div>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Daily Nutrition Targets</h2>
              <Button type="button" size="sm" variant="secondary" onClick={handleEstimate}>
                <Calculator className="h-3.5 w-3.5" /> Estimate (Mifflin-St Jeor)
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Calories (kcal)</label>
                <Input type="number" value={calories} onChange={(e) => setCalories(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Protein (g)</label>
                <Input type="number" value={proteinG} onChange={(e) => setProteinG(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Carbs (g)</label>
                <Input type="number" value={carbsG} onChange={(e) => setCarbsG(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Fat (g)</label>
                <Input type="number" value={fatG} onChange={(e) => setFatG(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Fibre (g)</label>
                <Input type="number" value={fibreG} onChange={(e) => setFibreG(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Calorie Tol. (%)</label>
                <Input type="number" value={calTol} onChange={(e) => setCalTol(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Protein Tol. (%)</label>
                <Input type="number" value={proTol} onChange={(e) => setProTol(Number(e.target.value))} />
              </div>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-base font-semibold">Budget, Time & Currency</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Daily Budget (INR)</label>
                <Input type="number" value={dailyBudget} onChange={(e) => setDailyBudget(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Weekly Budget (INR)</label>
                <Input type="number" value={weeklyBudget} onChange={(e) => setWeeklyBudget(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Spending Preference</label>
                <Select
                  value={spendingPref}
                  onChange={(e) => setSpendingPref(e.target.value as "budget" | "balanced" | "flexible")}
                >
                  <option value="budget">Budget-first (minimize spend)</option>
                  <option value="balanced">Balanced (value & nutrition)</option>
                  <option value="flexible">Flexible</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Max Prep Time (mins)</label>
                <Input type="number" value={maxPrep} onChange={(e) => setMaxPrep(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Display Currency</label>
                <Select value={currency} onChange={(e) => setCurrency(e.target.value as "INR" | "USD")}>
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($ est.)</option>
                </Select>
              </div>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-base font-semibold">Data Management & Safety</h2>
            <AlertBox variant="info" title="Medical & Data Accuracy Disclaimer">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{profile.disclaimer}</span>
              </div>
            </AlertBox>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setConfirmResetOpen("demo")}>
                <RotateCcw className="h-4 w-4" /> Reset Demo Profile
              </Button>
              <Button type="button" variant="danger" onClick={() => setConfirmResetOpen("database")}>
                <Trash2 className="h-4 w-4" /> Reset Entire Database
              </Button>
            </div>
          </Card>
        </div>

        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={saving}>
            <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save Settings"}
          </Button>
        </div>
      </form>

      <Modal
        open={Boolean(confirmResetOpen)}
        onClose={() => setConfirmResetOpen(null)}
        title={confirmResetOpen === "database" ? "Confirm Full Database Reset" : "Confirm Demo Reset"}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-[#44403c] dark:text-[#c7c5bc]">
            {confirmResetOpen === "database"
              ? "This will permanently erase all custom recipes, meal plans, history, pantry items, and ratings, restoring only the clean initial dataset."
              : "This will reset the user profile, pantry, and sample ratings back to the default demo configuration."}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmResetOpen(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleConfirmReset}>
              Confirm Reset
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
