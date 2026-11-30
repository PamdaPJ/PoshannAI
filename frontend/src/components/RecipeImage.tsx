/**
 * Offline-safe, crisp custom culinary SVG artwork mapped by recipe `image_key`.
 * Ensures zero broken thumbnails while giving every Indian dish category a distinct visual identity.
 */
const ART_PALETTES: Record<string, { bg: string; accent: string; dish: string; garnish: string; label: string }> = {
  poha: { bg: "#fef9c3", accent: "#ca8a04", dish: "#fde047", garnish: "#16a34a", label: "Poha & Grains" },
  upma: { bg: "#fef3c7", accent: "#d97706", dish: "#fcd34d", garnish: "#15803d", label: "Savory Rava" },
  idli: { bg: "#f1f5f9", accent: "#0f766e", dish: "#ffffff", garnish: "#ea580c", label: "Steamed Idli" },
  dosa: { bg: "#ffedd5", accent: "#c2410c", dish: "#fdba74", garnish: "#16a34a", label: "Crisp Dosa" },
  chilla: { bg: "#fef3c7", accent: "#b45309", dish: "#fbbf24", garnish: "#15803d", label: "Chilla" },
  oats: { bg: "#ecfdf5", accent: "#047857", dish: "#e2e8f0", garnish: "#f59e0b", label: "Wholesome Oats" },
  paneer: { bg: "#fff7ed", accent: "#ea580c", dish: "#ffffff", garnish: "#16a34a", label: "Paneer / Tofu" },
  eggs: { bg: "#fefce8", accent: "#ca8a04", dish: "#ffffff", garnish: "#ef4444", label: "Egg Dish" },
  roti: { bg: "#fef3c7", accent: "#92400e", dish: "#eab308", garnish: "#16a34a", label: "Flatbread" },
  dal: { bg: "#fef9c3", accent: "#a16207", dish: "#facc15", garnish: "#dc2626", label: "Dal & Tadka" },
  rajma: { bg: "#fee2e2", accent: "#991b1b", dish: "#b91c1c", garnish: "#16a34a", label: "Rajma Curry" },
  chole: { bg: "#ffedd5", accent: "#9a3412", dish: "#d97706", garnish: "#15803d", label: "Chole / Legume" },
  palak_paneer: { bg: "#dcfce7", accent: "#166534", dish: "#15803d", garnish: "#ffffff", label: "Palak Greens" },
  khichdi: { bg: "#fef9c3", accent: "#854d0e", dish: "#fde047", garnish: "#16a34a", label: "Khichdi Bowl" },
  pulao: { bg: "#ecfccb", accent: "#4d7c0f", dish: "#f8fafc", garnish: "#ea580c", label: "Pulao Rice" },
  chicken_curry: { bg: "#fee2e2", accent: "#b91c1c", dish: "#ea580c", garnish: "#16a34a", label: "Chicken Dish" },
  fish_curry: { bg: "#e0f2fe", accent: "#0369a1", dish: "#f97316", garnish: "#16a34a", label: "Coastal Seafood" },
  sabzi: { bg: "#dcfce7", accent: "#15803d", dish: "#22c55e", garnish: "#ca8a04", label: "Homestyle Sabzi" },
  sprouts: { bg: "#dcfce7", accent: "#166534", dish: "#86efac", garnish: "#ef4444", label: "Sprouts & Salad" },
  curd: { bg: "#f0fdf4", accent: "#0f766e", dish: "#ffffff", garnish: "#e11d48", label: "Curd / Dairy" },
  fruit: { bg: "#fce7f3", accent: "#be185d", dish: "#fb7185", garnish: "#16a34a", label: "Fresh Fruit" },
  snack: { bg: "#fef3c7", accent: "#b45309", dish: "#d97706", garnish: "#15803d", label: "Healthy Snack" },
  thali: { bg: "#f0fdf4", accent: "#15803d", dish: "#fde047", garnish: "#ea580c", label: "Indian Meal" },
};

export function RecipeImage({
  imageKey,
  name,
  className = "h-28 w-full",
}: {
  imageKey?: string;
  name: string;
  className?: string;
}) {
  const palette = ART_PALETTES[imageKey || "thali"] || ART_PALETTES.thali;

  return (
    <div
      className={`relative overflow-hidden rounded-lg border border-[#e6e3da]/80 dark:border-[#2a382f] ${className}`}
      style={{ backgroundColor: palette.bg }}
      role="img"
      aria-label={name}
    >
      <svg
        viewBox="0 0 240 120"
        className="h-full w-full"
        preserveAspectRatio="xMidYMid slice"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle cx="195" cy="24" r="38" fill={palette.accent} opacity="0.1" />
        <circle cx="40" cy="105" r="32" fill={palette.garnish} opacity="0.1" />
        {/* Plate shadow & rim */}
        <ellipse cx="120" cy="64" rx="54" ry="40" fill="#000000" opacity="0.06" />
        <ellipse cx="120" cy="60" rx="52" ry="38" fill="#ffffff" stroke={palette.accent} strokeWidth="2.5" />
        {/* Dish content */}
        <ellipse cx="120" cy="60" rx="38" ry="26" fill={palette.dish} opacity="0.92" />
        {/* Garnish accents */}
        <circle cx="108" cy="54" r="5" fill={palette.garnish} opacity="0.85" />
        <circle cx="132" cy="63" r="4" fill={palette.accent} opacity="0.8" />
        <circle cx="122" cy="49" r="3.5" fill={palette.garnish} opacity="0.75" />
        <path
          d="M104 68C112 73 128 73 136 68"
          stroke={palette.accent}
          strokeWidth="2.5"
          strokeLinecap="round"
          fill="none"
          opacity="0.7"
        />
      </svg>
      <span
        className="absolute bottom-1.5 left-2 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-[#292524] shadow-sm"
      >
        {palette.label}
      </span>
    </div>
  );
}
