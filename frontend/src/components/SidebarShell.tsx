import { useState } from "react";
import { NavLink } from "react-router-dom";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  CalendarRange,
  History,
  LayoutDashboard,
  Menu,
  Moon,
  Package,
  Settings,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import type { UserProfile } from "@/lib/types";
import { PoshannLogo } from "./Logo";
import { Badge, cn } from "./ui";

const NAV_ITEMS = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/meal-plan", label: "My Meal Plan", icon: CalendarDays },
  { to: "/weekly-planner", label: "Weekly Planner", icon: CalendarRange },
  { to: "/recipes", label: "Recipe Library", icon: BookOpen },
  { to: "/analytics", label: "Nutrition Analytics", icon: BarChart3 },
  { to: "/grocery", label: "Grocery Planner", icon: ShoppingCart },
  { to: "/pantry", label: "My Pantry", icon: Package },
  { to: "/history", label: "Meal History", icon: History },
  { to: "/preferences", label: "My Preferences", icon: SlidersHorizontal },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function SidebarShell({
  profile,
  theme,
  onToggleTheme,
  onOpenOnboarding,
  children,
}: {
  profile: UserProfile | null;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onOpenOnboarding: () => void;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white px-3.5 py-4 dark:bg-[#141b17]">
      <div className="space-y-5">
        <div className="flex items-center justify-between px-1.5">
          <PoshannLogo />
          <button
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1 text-[#6b675f] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-brand-50 text-brand-800 dark:bg-brand-950/60 dark:text-brand-300"
                    : "text-[#44403c] hover:bg-[#f4f2eb] dark:text-[#c7c5bc] dark:hover:bg-[#1e2822]"
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="space-y-3 border-t border-[#eceae0] pt-3 dark:border-[#253129]">
        <button
          onClick={onOpenOnboarding}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50/70 px-3 py-2 text-xs font-semibold text-brand-800 hover:bg-brand-100/70 dark:border-brand-800/60 dark:bg-brand-950/40 dark:text-brand-300"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Setup / Onboarding Wizard
        </button>

        {profile && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#eceae0] bg-[#faf9f5] p-2.5 dark:border-[#253129] dark:bg-[#111613]">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-xs font-semibold text-[#1c1917] dark:text-[#ecebe4]">
                  {profile.name}
                </span>
                {profile.is_demo && <Badge variant="green">Demo</Badge>}
              </div>
              <p className="truncate text-[11px] text-[#6b675f] dark:text-[#9ca39b]">
                {profile.nutrition_target?.calories.toFixed(0)} kcal • ₹{profile.daily_budget_inr}/day
              </p>
            </div>
            <button
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              className="rounded-lg border border-[#e6e3da] bg-white p-1.5 text-[#44403c] hover:bg-[#f1efe7] dark:border-[#2a382f] dark:bg-[#171f1a] dark:text-[#ecebe4]"
            >
              {theme === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#faf9f5] text-[#1c1917] dark:bg-[#111613] dark:text-[#ecebe4]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 border-r border-[#e6e3da] dark:border-[#253129] lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-64 border-r border-[#e6e3da] dark:border-[#253129]">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-[#e6e3da] bg-[#faf9f5]/90 px-4 py-3 backdrop-blur-sm lg:hidden dark:border-[#253129] dark:bg-[#111613]/90">
          <button
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
            className="rounded-lg border border-[#e6e3da] bg-white p-1.5 dark:border-[#2a382f] dark:bg-[#171f1a]"
          >
            <Menu className="h-5 w-5" />
          </button>
          <PoshannLogo />
          <button
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="rounded-lg border border-[#e6e3da] bg-white p-1.5 dark:border-[#2a382f] dark:bg-[#171f1a]"
          >
            {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
