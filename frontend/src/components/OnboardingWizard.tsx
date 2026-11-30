import { useState } from "react";
import { Calculator, Check, ChevronLeft, ChevronRight, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api";
import type { UserProfile } from "@/lib/types";
import { AlertBox, Badge, Button, Input, Modal, Select } from "./ui";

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

export function OnboardingWizard({
  open,
  profile,
  onClose,
  onSaved,
}: {
  open: boolean;
  profile: UserProfile;
  onClose: () => void;
  onSaved: (updated: UserProfile) => void;
}) {
  const [step, setStep] = useState(1);
  const [name, setName] = useState(profile.name);
  const [age, setAge] = useState(profile.age);
  const [sex, setSex] = useState(profile.sex || "male");
  const [heightCm, setHeightCm] = useState(profile.height_cm);
  const [weightKg, setWeightKg] = useState(profile.weight_kg);
  const [activityLevel, setActivityLevel] = useState(profile.activity_level);
  const [objective, setObjective] = useState(profile.dietary_objective);

  const [calories, setCalories] = useState(profile.nutrition_target?.calories ?? 2150);
  const [proteinG, setProteinG] = useState(profile.nutrition_target?.protein_g ?? 82);
  const [carbsG, setCarbsG] = useState(profile.nutrition_target?.carbs_g ?? 270);
  const [fatG, setFatG] = useState(profile.nutrition_target?.fat_g ?? 64);
  const [fibreG, setFibreG] = useState(profile.nutrition_target?.fibre_g ?? 30);
  const [estWarnings, setEstWarnings] = useState<string[]>(profile.safety_warnings || []);
  const [estMethod, setEstMethod] = useState(profile.nutrition_target?.estimation_method || "mifflin_st_jeor");

  const [dietaryPattern, setDietaryPattern] = useState(
    profile.dietary_restriction?.dietary_pattern || "vegetarian"
  );
  const [allergies, setAllergies] = useState<string[]>(
    profile.allergies.map((a) => a.allergen_name)
  );
  const [customAllergy, setCustomAllergy] = useState("");
  const [dailyBudget, setDailyBudget] = useState(profile.daily_budget_inr);
  const [weeklyBudget, setWeeklyBudget] = useState(profile.weekly_budget_inr);
  const [maxPrep, setMaxPrep] = useState(profile.max_prep_time_mins);
  const [saving, setSaving] = useState(false);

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
    setEstWarnings(res.warnings);
    setEstMethod("mifflin_st_jeor");
  };

  const toggleAllergy = (a: string) => {
    setAllergies((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const addCustomAllergy = () => {
    const norm = customAllergy.trim().toLowerCase();
    if (norm && !allergies.includes(norm)) {
      setAllergies((prev) => [...prev, norm]);
    }
    setCustomAllergy("");
  };

  const handleFinish = async () => {
    setSaving(true);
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
        max_prep_time_mins: maxPrep,
        onboarded: true,
        nutrition_target: {
          ...(profile.nutrition_target || {}),
          calories,
          protein_g: proteinG,
          carbs_g: carbsG,
          fat_g: fatG,
          fibre_g: fibreG,
          estimation_method: estMethod,
          safety_acknowledged: true,
        },
        dietary_restriction: {
          ...(profile.dietary_restriction || { custom_exclusions_json: [], relaxed_budget: false }),
          dietary_pattern: dietaryPattern,
        },
        allergies,
      });
      onSaved(updated);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Personalize PoshannAI" maxWidth="max-w-2xl">
      <div className="space-y-5">
        {/* Stepper */}
        <div className="flex items-center justify-between text-xs">
          {[1, 2, 3].map((s) => (
            <div key={s} className="flex items-center gap-2">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full font-semibold ${
                  step >= s
                    ? "bg-brand-700 text-white"
                    : "bg-[#eceae0] text-[#6b675f] dark:bg-[#253129]"
                }`}
              >
                {s}
              </span>
              <span className={step === s ? "font-semibold" : "text-[#6b675f]"}>
                {s === 1 ? "Personal & Goal" : s === 2 ? "Nutrition Targets" : "Diet, Allergies & Budget"}
              </span>
            </div>
          ))}
        </div>

        {step === 1 && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Name or Nickname</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Age (years)</label>
              <Input type="number" value={age} onChange={(e) => setAge(Number(e.target.value))} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Sex (optional, for Mifflin-St Jeor)</label>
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
                <option value="sedentary">Sedentary (desk job)</option>
                <option value="light">Light (1-3 days/week)</option>
                <option value="moderate">Moderate (3-5 days/week)</option>
                <option value="active">Active (6-7 days/week)</option>
                <option value="very_active">Very Active (physical work/athlete)</option>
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
                <option value="weight_loss">Weight Loss (moderate)</option>
                <option value="weight_gain">Weight Gain</option>
              </Select>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#eceae0] bg-[#faf9f5] p-3 dark:border-[#253129] dark:bg-[#111613]">
              <div className="text-xs">
                <p className="font-semibold">Optional Target Estimation (Mifflin-St Jeor)</p>
                <p className="text-[#6b675f]">Generates a starting baseline; all fields below remain editable.</p>
              </div>
              <Button variant="secondary" size="sm" onClick={handleEstimate}>
                <Calculator className="h-3.5 w-3.5" /> Estimate Targets
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Daily Calories (kcal)</label>
                <Input
                  type="number"
                  value={calories}
                  onChange={(e) => {
                    setCalories(Number(e.target.value));
                    setEstMethod("manual");
                  }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Protein (g)</label>
                <Input
                  type="number"
                  value={proteinG}
                  onChange={(e) => {
                    setProteinG(Number(e.target.value));
                    setEstMethod("manual");
                  }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Carbohydrates (g)</label>
                <Input
                  type="number"
                  value={carbsG}
                  onChange={(e) => {
                    setCarbsG(Number(e.target.value));
                    setEstMethod("manual");
                  }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Fat (g)</label>
                <Input
                  type="number"
                  value={fatG}
                  onChange={(e) => {
                    setFatG(Number(e.target.value));
                    setEstMethod("manual");
                  }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Fibre (g, optional)</label>
                <Input
                  type="number"
                  value={fibreG}
                  onChange={(e) => {
                    setFibreG(Number(e.target.value));
                    setEstMethod("manual");
                  }}
                />
              </div>
            </div>

            {estWarnings.length > 0 && (
              <AlertBox variant="warning" title="Safety Notice">
                {estWarnings.map((w, i) => (
                  <p key={i}>• {w}</p>
                ))}
              </AlertBox>
            )}

            <AlertBox variant="info" title="Informational Guidance Only">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{profile.disclaimer}</span>
              </div>
            </AlertBox>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Dietary Classification</label>
                <Select
                  value={dietaryPattern}
                  onChange={(e) =>
                    setDietaryPattern(
                      e.target.value as "vegetarian" | "vegan" | "eggetarian" | "non_vegetarian" | "jain_friendly"
                    )
                  }
                >
                  <option value="vegetarian">Vegetarian</option>
                  <option value="vegan">Vegan</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="non_vegetarian">Non-Vegetarian</option>
                  <option value="jain_friendly">Jain-friendly (No onion/garlic/root veg)</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Max Prep Time (mins)</label>
                <Input type="number" value={maxPrep} onChange={(e) => setMaxPrep(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Daily Budget (INR)</label>
                <Input type="number" value={dailyBudget} onChange={(e) => setDailyBudget(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Weekly Budget (INR)</label>
                <Input type="number" value={weeklyBudget} onChange={(e) => setWeeklyBudget(Number(e.target.value))} />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium">
                Allergy Exclusions (Hard-enforced by Backend Optimizer)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_ALLERGENS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergy(a)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                      allergies.includes(a)
                        ? "border-red-500 bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300"
                        : "border-[#dcd8cc] hover:bg-[#f4f2eb] dark:border-[#2e3d33]"
                    }`}
                  >
                    {a.replace("_", " ")}
                  </button>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <Input
                  placeholder="Add custom allergy (e.g. mushroom, brinjal)"
                  value={customAllergy}
                  onChange={(e) => setCustomAllergy(e.target.value)}
                />
                <Button type="button" variant="outline" onClick={addCustomAllergy}>
                  Add
                </Button>
              </div>
              {allergies.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {allergies.map((a) => (
                    <Badge key={a} variant="red">
                      {a}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-[#eceae0] pt-4 dark:border-[#253129]">
          <Button variant="ghost" onClick={onClose}>
            Explore Demo As-Is
          </Button>
          <div className="flex gap-2">
            {step > 1 && (
              <Button variant="outline" onClick={() => setStep((s) => s - 1)}>
                <ChevronLeft className="h-4 w-4" /> Back
              </Button>
            )}
            {step < 3 ? (
              <Button onClick={() => setStep((s) => s + 1)}>
                Next <ChevronRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button onClick={handleFinish} disabled={saving}>
                <Check className="h-4 w-4" /> {saving ? "Saving..." : "Save & Start Planning"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
