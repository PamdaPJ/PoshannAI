import { useEffect, useState } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { api } from "@/lib/api";
import type { UserProfile } from "@/lib/types";
import { OnboardingWizard } from "@/components/OnboardingWizard";
import { SidebarShell } from "@/components/SidebarShell";
import { GroceryPlannerPage } from "@/pages/GroceryPlannerPage";
import { MealHistoryPage } from "@/pages/MealHistoryPage";
import { MealPlanPage } from "@/pages/MealPlanPage";
import { NutritionAnalyticsPage } from "@/pages/NutritionAnalyticsPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { PantryPage } from "@/pages/PantryPage";
import { PreferencesPage } from "@/pages/PreferencesPage";
import { RecipeLibraryPage } from "@/pages/RecipeLibraryPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { WeeklyPlannerPage } from "@/pages/WeeklyPlannerPage";

export function App() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchProfile = async () => {
    try {
      const p = await api.getProfile();
      setProfile(p);
      setTheme(p.theme === "dark" ? "dark" : "light");
    } catch (err) {
      setLoadError((err as Error).message || "Could not connect to PoshannAI backend API.");
    }
  };

  useEffect(() => {
    fetchProfile();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [theme]);

  const handleToggleTheme = async () => {
    const next: "light" | "dark" = theme === "light" ? "dark" : "light";
    setTheme(next);
    if (profile) {
      const updated = await api.updateProfile({ theme: next });
      setProfile(updated);
    }
  };

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#faf9f5] p-6 text-center">
        <div className="max-w-md space-y-3 rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold text-red-700">PoshannAI Backend Unavailable</h1>
          <p className="text-sm text-[#44403c]">{loadError}</p>
          <button
            onClick={() => {
              setLoadError(null);
              fetchProfile();
            }}
            className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-medium text-white"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#faf9f5] text-sm text-[#6b675f] dark:bg-[#111613]">
        Loading PoshannAI workspace...
      </div>
    );
  }

  return (
    <BrowserRouter>
      <SidebarShell
        profile={profile}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenOnboarding={() => setOnboardingOpen(true)}
      >
        <Routes>
          <Route path="/" element={<OverviewPage profile={profile} onPlanGenerated={fetchProfile} />} />
          <Route path="/meal-plan" element={<MealPlanPage profile={profile} />} />
          <Route path="/weekly-planner" element={<WeeklyPlannerPage profile={profile} />} />
          <Route path="/recipes" element={<RecipeLibraryPage profile={profile} />} />
          <Route path="/analytics" element={<NutritionAnalyticsPage profile={profile} />} />
          <Route path="/grocery" element={<GroceryPlannerPage profile={profile} />} />
          <Route path="/pantry" element={<PantryPage profile={profile} />} />
          <Route path="/history" element={<MealHistoryPage profile={profile} />} />
          <Route
            path="/preferences"
            element={<PreferencesPage profile={profile} onProfileUpdated={setProfile} />}
          />
          <Route
            path="/settings"
            element={
              <SettingsPage
                profile={profile}
                theme={theme}
                onToggleTheme={handleToggleTheme}
                onProfileUpdated={setProfile}
              />
            }
          />
        </Routes>
      </SidebarShell>

      <OnboardingWizard
        open={onboardingOpen}
        profile={profile}
        onClose={() => setOnboardingOpen(false)}
        onSaved={setProfile}
      />
    </BrowserRouter>
  );
}

export default App;
