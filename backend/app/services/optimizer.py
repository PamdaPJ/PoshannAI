"""Core OR-Tools CP-SAT Utility-Based Meal Optimization Engine for PoshannAI."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import time
from typing import Any
from ortools.sat.python import cp_model
from sqlalchemy.orm import Session, joinedload

from app.models import (
    MealSlot,
    PantryInventory,
    PlannedMeal,
    Recipe,
    RecipeIngredient,
    UserProfile,
)
from app.services.nutrition import scale_recipe_nutrition
from app.services.preferences import get_user_taste_map

DAYS_OF_WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
SERVING_OPTIONS_MAIN = [0.75, 1.0, 1.25, 1.5]
SERVING_OPTIONS_SNACK = [0.5, 0.75, 1.0, 1.25, 1.5]


class InfeasiblePlanError(Exception):
    """Raised when hard dietary, allergy, budget, or time constraints admit no feasible schedule."""

    def __init__(self, reason: str, conflicts: list[str], suggestions: list[str]):
        super().__init__(reason)
        self.reason = reason
        self.conflicts = conflicts
        self.suggestions = suggestions


@dataclass
class CandidateOption:
    recipe: Recipe
    servings: float
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    fibre_g: float
    cost_inr: float
    taste_score: float
    practicality_score: float
    pantry_matches: list[str]
    pantry_bonus: float


def _parse_days_until_expiry(expiry_date: str | None) -> int | None:
    if not expiry_date:
        return None
    try:
        exp = datetime.fromisoformat(expiry_date).date()
        today = datetime.now(timezone.utc).date()
        return (exp - today).days
    except ValueError:
        return None


def get_usable_pantry_map(db: Session, user_id: int) -> dict[int, dict]:
    """Return non-expired pantry ingredients with quantity_grams and urgency weight."""
    rows = (
        db.query(PantryInventory)
        .options(joinedload(PantryInventory.ingredient))
        .filter(PantryInventory.user_id == user_id, PantryInventory.quantity_grams > 0)
        .all()
    )
    pantry: dict[int, dict] = {}
    for row in rows:
        days_left = _parse_days_until_expiry(row.expiry_date)
        if days_left is not None and days_left < 0:
            # Never assume an expired ingredient remains safe beyond its usable date
            continue
        urgency = 1.6 if (days_left is not None and days_left <= 5) else 1.0
        pantry[row.ingredient_id] = {
            "name": row.ingredient.name if row.ingredient else f"Ingredient #{row.ingredient_id}",
            "quantity_grams": row.quantity_grams,
            "days_left": days_left,
            "urgency": urgency,
        }
    return pantry


def filter_eligible_recipes(
    recipes: list[Recipe],
    user: UserProfile,
    ignore_prep_limit: bool = False,
) -> tuple[list[Recipe], dict[str, int]]:
    """
    Strictly enforce hard backend filters:
    1. Allergies (checked against recipe allergens, ingredient allergens, and ingredient names)
    2. Dietary classification (vegan, vegetarian, eggetarian, non_vegetarian, jain_friendly)
    3. Custom exclusions
    4. Maximum acceptable preparation time
    """
    user_allergens = {a.allergen_name.lower().strip() for a in (user.allergies or []) if a.allergen_name.strip()}
    diet_pattern = user.dietary_restriction.dietary_pattern if user.dietary_restriction else "vegetarian"
    custom_exclusions = [
        kw.lower().strip()
        for kw in (user.dietary_restriction.custom_exclusions_json or [])
        if kw and kw.strip()
    ] if user.dietary_restriction else []
    max_prep = int(user.max_prep_time_mins or 60)

    stats = {
        "total": len(recipes),
        "allergy_excluded": 0,
        "diet_excluded": 0,
        "custom_excluded": 0,
        "prep_excluded": 0,
    }
    eligible: list[Recipe] = []

    for r in recipes:
        # 1. Hard allergy check
        recipe_allergens = {a.lower().strip() for a in (r.allergens_json or [])}
        ing_allergens = set()
        ing_names_lower = []
        for ri in (r.ingredients or []):
            if ri.ingredient:
                ing_names_lower.append(ri.ingredient.name.lower())
                for a in (ri.ingredient.allergens_json or []):
                    ing_allergens.add(a.lower().strip())
        all_allergens = recipe_allergens | ing_allergens

        allergy_hit = False
        for ua in user_allergens:
            if ua in all_allergens or any(ua in iname for iname in ing_names_lower) or ua in r.name.lower():
                allergy_hit = True
                break
        if allergy_hit:
            stats["allergy_excluded"] += 1
            continue

        # 2. Hard dietary classification check
        tags = set(r.dietary_tags_json or [])
        if diet_pattern == "jain_friendly":
            if not r.is_jain_friendly or "jain_friendly" not in tags:
                stats["diet_excluded"] += 1
                continue
        elif diet_pattern not in tags:
            stats["diet_excluded"] += 1
            continue

        # 3. Custom exclusions
        if custom_exclusions:
            haystack = f"{r.name} {r.description} {r.primary_ingredient} {' '.join(ing_names_lower)}".lower()
            if any(kw in haystack for kw in custom_exclusions):
                stats["custom_excluded"] += 1
                continue

        # 4. Prep time check
        if not ignore_prep_limit and r.prep_time_mins > max_prep:
            stats["prep_excluded"] += 1
            continue

        eligible.append(r)

    return eligible, stats


def compute_practicality_score(
    recipe: Recipe,
    user: UserProfile,
    pantry_map: dict[int, dict],
) -> tuple[float, list[str], float]:
    """
    Compute Practicality Utility P in [0, 1] from prep time, cook time, difficulty, equipment, and pantry usage.
    """
    total_time = recipe.prep_time_mins + recipe.cook_time_mins
    prep_pref = user.food_preference.prep_preference if user.food_preference else "balanced"
    target_time = 20.0 if prep_pref == "quick" else 35.0 if prep_pref == "balanced" else 50.0
    time_score = max(0.0, min(1.0, 1.0 - max(0.0, total_time - target_time) / 45.0))

    diff_score = {"easy": 1.0, "medium": 0.72, "hard": 0.40}.get(recipe.difficulty, 0.7)
    equip_count = len([e for e in (recipe.equipment_json or []) if e != "none"])
    equip_score = max(0.4, 1.0 - 0.15 * max(0, equip_count - 1))

    # Pantry availability score
    ing_links = recipe.ingredients or []
    matched_names: list[str] = []
    pantry_weight_sum = 0.0
    if ing_links:
        for ri in ing_links:
            if ri.ingredient_id in pantry_map and pantry_map[ri.ingredient_id]["quantity_grams"] >= ri.quantity_grams * 0.5:
                p_info = pantry_map[ri.ingredient_id]
                matched_names.append(p_info["name"])
                pantry_weight_sum += 1.0 * p_info["urgency"]
        pantry_ratio = min(1.0, pantry_weight_sum / max(len(ing_links), 1))
    else:
        pantry_ratio = 0.0

    score = 0.42 * time_score + 0.23 * diff_score + 0.15 * equip_score + 0.20 * pantry_ratio
    return round(min(max(score, 0.0), 1.0), 4), matched_names, round(pantry_ratio, 4)


def evaluate_nutrition_utility(
    totals: dict[str, float],
    user: UserProfile,
    num_days: int = 1,
) -> float:
    """
    Compute exact normalized Nutritional Utility N in [0, 1].
    Uses configurable acceptable ranges and penalizes deficiencies/excesses proportionally.
    """
    nt = user.nutrition_target
    if not nt:
        return 0.75

    def component_score(actual: float, target: float, tol_pct: float, deficit_mult: float = 1.25) -> float:
        if target <= 0:
            return 1.0
        rel_dev = (actual - target) / target
        tol = max(tol_pct / 100.0, 0.05)
        abs_dev = abs(rel_dev)
        if abs_dev <= tol:
            # Smooth reward inside tolerance band (1.0 at exact target, ~0.85 at band edge)
            return 1.0 - 0.15 * (abs_dev / tol)
        excess = abs_dev - tol
        mult = deficit_mult if rel_dev < 0 else 1.05
        return max(0.0, 0.85 - mult * excess * 1.4)

    cal_s = component_score(totals["calories"], nt.calories * num_days, nt.calorie_tolerance_pct, 1.35)
    pro_s = component_score(totals["protein_g"], nt.protein_g * num_days, nt.protein_tolerance_pct, 1.45)
    carb_s = component_score(totals["carbs_g"], nt.carbs_g * num_days, nt.carbs_tolerance_pct, 1.1)
    fat_s = component_score(totals["fat_g"], nt.fat_g * num_days, nt.fat_tolerance_pct, 1.1)

    if nt.fibre_g and nt.fibre_g > 0:
        fib_s = component_score(totals["fibre_g"], nt.fibre_g * num_days, nt.fibre_tolerance_pct, 1.15)
        score = 0.35 * cal_s + 0.30 * pro_s + 0.15 * carb_s + 0.12 * fat_s + 0.08 * fib_s
    else:
        score = 0.38 * cal_s + 0.32 * pro_s + 0.16 * carb_s + 0.14 * fat_s

    return round(min(max(score, 0.0), 1.0), 4)


def evaluate_budget_utility(total_cost: float, budget_limit: float, spending_pref: str, relaxed: bool) -> float:
    """
    Compute Budget Utility B in [0, 1].
    Rewards affordability without blindly collapsing nutrition to zero cost.
    """
    if budget_limit <= 0:
        return 0.5
    ratio = total_cost / budget_limit
    if ratio > 1.0:
        if not relaxed:
            return 0.0
        return round(max(0.0, 0.5 - (ratio - 1.0) * 1.2), 4)

    if spending_pref == "budget":
        # Prefers lower cost while avoiding extreme under-spending penalty
        return round(min(1.0, 0.72 + 0.28 * (1.0 - ratio)), 4)
    if spending_pref == "flexible":
        return round(min(1.0, 0.90 + 0.10 * (1.0 - abs(ratio - 0.85))), 4)
    # "balanced": sweet spot at 65-95% of budget
    if ratio >= 0.55:
        return round(min(1.0, 0.82 + 0.18 * (1.0 - abs(ratio - 0.80) / 0.45)), 4)
    return round(0.75 + 0.15 * (ratio / 0.55), 4)


def evaluate_variety_utility(selected_recipes: list[Recipe], num_days: int = 1) -> float:
    """
    Compute Variety Utility V in [0, 1] across recipes, main ingredients, cuisines, and food groups.
    """
    if not selected_recipes:
        return 0.0
    n = len(selected_recipes)
    unique_recipes = len({r.id for r in selected_recipes})
    unique_primary = len({r.primary_ingredient for r in selected_recipes})
    unique_cuisines = len({r.cuisine for r in selected_recipes})
    unique_groups = len({r.food_group for r in selected_recipes})

    if num_days == 1:
        r_ratio = unique_recipes / n
        p_ratio = unique_primary / n
        c_ratio = min(1.0, unique_cuisines / min(n, 3))
        g_ratio = min(1.0, unique_groups / min(n, 4))
    else:
        r_ratio = min(1.0, unique_recipes / max(n * 0.65, 1))
        p_ratio = min(1.0, unique_primary / max(n * 0.45, 1))
        c_ratio = min(1.0, unique_cuisines / 4.0)
        g_ratio = min(1.0, unique_groups / 5.0)

    score = 0.40 * r_ratio + 0.28 * p_ratio + 0.17 * c_ratio + 0.15 * g_ratio
    return round(min(max(score, 0.0), 1.0), 4)


def evaluate_schedule_utility(
    chosen_items: list[dict],
    user: UserProfile,
    num_days: int = 1,
) -> dict:
    """
    Calculate exact N, B, T, V, P and total weighted utility U = wN*N + wB*B + wT*T + wV*V + wP*P.
    """
    totals = {
        "calories": sum(i["calories"] for i in chosen_items),
        "protein_g": sum(i["protein_g"] for i in chosen_items),
        "carbs_g": sum(i["carbs_g"] for i in chosen_items),
        "fat_g": sum(i["fat_g"] for i in chosen_items),
        "fibre_g": sum(i["fibre_g"] for i in chosen_items),
        "cost_inr": sum(i["cost_inr"] for i in chosen_items),
    }
    n_score = evaluate_nutrition_utility(totals, user, num_days=num_days)
    budget_limit = user.weekly_budget_inr if num_days == 7 else user.daily_budget_inr
    relaxed = user.dietary_restriction.relaxed_budget if user.dietary_restriction else False
    b_score = evaluate_budget_utility(totals["cost_inr"], budget_limit, user.spending_preference, relaxed)
    t_score = round(sum(i["taste_score"] for i in chosen_items) / max(len(chosen_items), 1), 4)
    v_score = evaluate_variety_utility([i["recipe"] for i in chosen_items], num_days=num_days)
    p_score = round(sum(i["practicality_score"] for i in chosen_items) / max(len(chosen_items), 1), 4)

    uw = user.utility_weights
    w_n = uw.w_nutrition if uw else 0.45
    w_b = uw.w_budget if uw else 0.20
    w_t = uw.w_taste if uw else 0.20
    w_v = uw.w_variety if uw else 0.10
    w_p = uw.w_practicality if uw else 0.05

    u_total = round(w_n * n_score + w_b * b_score + w_t * t_score + w_v * v_score + w_p * p_score, 4)
    return {
        "totals": {k: round(v, 2) for k, v in totals.items()},
        "nutrition_score": n_score,
        "budget_score": b_score,
        "taste_score": t_score,
        "variety_score": v_score,
        "practicality_score": p_score,
        "utility_score": u_total,
        "weights_used": {
            "nutrition": w_n,
            "budget": w_b,
            "taste": w_t,
            "variety": w_v,
            "practicality": w_p,
        },
    }


def _slot_matches_recipe(slot_key: str, recipe: Recipe) -> bool:
    eligible_slots = recipe.eligible_slots_json or []
    if slot_key in eligible_slots:
        return True
    if "snack" in slot_key and (recipe.meal_category == "snack" or any("snack" in s for s in eligible_slots)):
        return True
    if slot_key == "late_snack" and recipe.meal_category in ("snack", "breakfast"):
        return True
    return False


def _build_candidates_for_slot(
    slot: MealSlot,
    eligible_recipes: list[Recipe],
    user: UserProfile,
    taste_map: dict[int, tuple[float, dict]],
    pantry_map: dict[int, dict],
    exclude_recipe_ids: set[int] | None = None,
) -> list[CandidateOption]:
    is_snack = "snack" in slot.slot_key
    mults = list(SERVING_OPTIONS_SNACK if is_snack else SERVING_OPTIONS_MAIN)
    if user.nutrition_target and user.nutrition_target.calories >= 2600 and not is_snack:
        mults.append(2.0)

    candidates: list[CandidateOption] = []
    for r in eligible_recipes:
        if exclude_recipe_ids and r.id in exclude_recipe_ids:
            continue
        if not _slot_matches_recipe(slot.slot_key, r):
            continue
        t_score = taste_map.get(r.id, (0.50, {}))[0]
        p_score, pantry_matches, pantry_ratio = compute_practicality_score(r, user, pantry_map)
        for m in mults:
            scaled = scale_recipe_nutrition(r, m)
            candidates.append(
                CandidateOption(
                    recipe=r,
                    servings=m,
                    calories=scaled["calories"],
                    protein_g=scaled["protein_g"],
                    carbs_g=scaled["carbs_g"],
                    fat_g=scaled["fat_g"],
                    fibre_g=scaled["fibre_g"],
                    cost_inr=scaled["cost_inr"],
                    taste_score=t_score,
                    practicality_score=p_score,
                    pantry_matches=pantry_matches,
                    pantry_bonus=pantry_ratio,
                )
            )
    return candidates


def _diagnose_infeasibility(
    db: Session,
    user: UserProfile,
    slots: list[MealSlot],
    slot_candidates: dict[str, list[CandidateOption]],
    all_recipes: list[Recipe],
    filter_stats: dict[str, int],
    locked_items: dict[str, PlannedMeal],
    budget_limit: float,
) -> InfeasiblePlanError:
    conflicts: list[str] = []
    suggestions: list[str] = []

    empty_slots = [s for s in slots if not slot_candidates.get(s.slot_key)]
    if empty_slots:
        names = ", ".join(s.display_name for s in empty_slots)
        conflicts.append(f"No eligible recipes available for meal slot(s): {names}.")
        if filter_stats["prep_excluded"] > 0:
            suggestions.append(
                f"Increase maximum preparation time above {user.max_prep_time_mins} minutes ({filter_stats['prep_excluded']} recipes were filtered by prep time)."
            )
        if filter_stats["custom_excluded"] > 0:
            suggestions.append("Review custom dietary exclusions, which removed matching recipes.")
        suggestions.append("Add custom recipes for the empty meal slot(s) or adjust dietary filters.")

    if not empty_slots:
        # Check minimum cost across slots
        min_cost = 0.0
        min_cals = 0.0
        max_cals = 0.0
        for s in slots:
            if s.slot_key in locked_items:
                lm = locked_items[s.slot_key]
                min_cost += lm.cost_inr
                min_cals += lm.calories
                max_cals += lm.calories
            else:
                opts = slot_candidates[s.slot_key]
                min_cost += min(o.cost_inr for o in opts)
                min_cals += min(o.calories for o in opts)
                max_cals += max(o.calories for o in opts)

        if min_cost > budget_limit + 0.01:
            conflicts.append(
                f"Minimum feasible cost across all {len(slots)} meal slots is ₹{min_cost:.2f}, exceeding your ₹{budget_limit:.2f} limit."
            )
            suggestions.append(f"Increase daily budget to at least ₹{int(min_cost + 20)} or enable the 'Relaxed Budget' option.")

        nt = user.nutrition_target
        if nt:
            cal_low = nt.calories * (1.0 - nt.calorie_tolerance_pct / 100.0)
            cal_high = nt.calories * (1.0 + nt.calorie_tolerance_pct / 100.0)
            if max_cals < cal_low:
                conflicts.append(
                    f"Maximum achievable calories ({max_cals:.0f} kcal) with current recipes/prep time is below your lower target ({cal_low:.0f} kcal)."
                )
                suggestions.append("Enable an additional snack slot, relax calorie tolerance, or increase max prep time.")
            if min_cals > cal_high:
                conflicts.append(
                    f"Minimum achievable calories ({min_cals:.0f} kcal) exceeds your upper calorie limit ({cal_high:.0f} kcal)."
                )
                suggestions.append("Disable one snack slot or widen calorie tolerance percentage.")

    if not conflicts:
        conflicts.append("Combined constraints (locked meals, budget limit, and strict nutrition bounds) leave no feasible solution.")
        suggestions.append("Try unlocking some meals, increasing budget slightly, or widening nutritional tolerance percentages.")

    reason = " ".join(conflicts)
    return InfeasiblePlanError(reason=reason, conflicts=conflicts, suggestions=suggestions)


def _solve_single_day_cpsat(
    slots: list[MealSlot],
    slot_candidates: dict[str, list[CandidateOption]],
    user: UserProfile,
    locked_items: dict[str, PlannedMeal] | None = None,
    budget_override: float | None = None,
    seed_offset: int = 0,
    prev_day_recipe_ids: set[int] | None = None,
    weekly_recipe_counts: dict[int, int] | None = None,
) -> tuple[list[dict], str, float]:
    """
    Solve one day's meal schedule using Google OR-Tools CP-SAT.
    Returns (chosen_items_for_slots, solver_status_name, solve_time_ms).
    """
    t0 = time.perf_counter()
    model = cp_model.CpModel()
    locked_items = locked_items or {}
    nt = user.nutrition_target
    uw = user.utility_weights
    w_n = uw.w_nutrition if uw else 0.45
    w_b = uw.w_budget if uw else 0.20
    w_t = uw.w_taste if uw else 0.20
    w_v = uw.w_variety if uw else 0.10
    w_p = uw.w_practicality if uw else 0.05

    budget_limit = budget_override if budget_override is not None else user.daily_budget_inr
    relaxed = user.dietary_restriction.relaxed_budget if user.dietary_restriction else False

    # Decision variables: x[(slot_key, idx)] in {0, 1}
    x: dict[tuple[str, int], cp_model.IntVar] = {}
    option_lookup: dict[tuple[str, int], CandidateOption] = {}
    recipe_vars: dict[int, list[cp_model.IntVar]] = {}
    primary_vars: dict[str, list[cp_model.IntVar]] = {}
    cuisine_vars: dict[str, list[cp_model.IntVar]] = {}

    for slot in slots:
        opts = slot_candidates[slot.slot_key]
        slot_bools = []
        for idx, opt in enumerate(opts):
            var = model.NewBoolVar(f"x_{slot.slot_key}_{idx}")
            x[(slot.slot_key, idx)] = var
            option_lookup[(slot.slot_key, idx)] = opt
            slot_bools.append(var)
            recipe_vars.setdefault(opt.recipe.id, []).append(var)
            primary_vars.setdefault(opt.recipe.primary_ingredient, []).append(var)
            cuisine_vars.setdefault(opt.recipe.cuisine, []).append(var)

        # Exactly one candidate option per slot
        model.Add(sum(slot_bools) == 1)

    # Hard constraint: no duplicate recipe within the same day (unless pool for a slot overlaps with locked and has no choice)
    total_distinct_available = len(recipe_vars)
    if total_distinct_available >= len(slots):
        for r_id, vars_list in recipe_vars.items():
            if len(vars_list) > 1:
                model.Add(sum(vars_list) <= 1)

    # Hard budget constraint (scaled to paise/integer cents * 100)
    SCALE = 100
    cost_expr = sum(
        int(round(opt.cost_inr * SCALE)) * var
        for key, var in x.items()
        for opt in [option_lookup[key]]
    )
    budget_int = int(round(budget_limit * SCALE))
    if not relaxed:
        model.Add(cost_expr <= budget_int)

    # Nutritional linear expressions (scaled by 10 for precision)
    NSCALE = 10
    cal_expr = sum(int(round(opt.calories * NSCALE)) * var for key, var in x.items() for opt in [option_lookup[key]])
    pro_expr = sum(int(round(opt.protein_g * NSCALE)) * var for key, var in x.items() for opt in [option_lookup[key]])
    carb_expr = sum(int(round(opt.carbs_g * NSCALE)) * var for key, var in x.items() for opt in [option_lookup[key]])
    fat_expr = sum(int(round(opt.fat_g * NSCALE)) * var for key, var in x.items() for opt in [option_lookup[key]])
    fib_expr = sum(int(round(opt.fibre_g * NSCALE)) * var for key, var in x.items() for opt in [option_lookup[key]])

    # Nutritional target deviations + penalty variables
    # Objective operates on integer utility units (target max ~ 100,000)
    penalty_terms = []

    if nt:
        def add_nutrient_penalty(expr, target_val: float, tol_pct: float, weight_pts: int, deficit_factor: float = 1.4, hard_band_mult: float | None = None):
            t_int = int(round(target_val * NSCALE))
            if t_int <= 0:
                return
            tol_int = max(int(round(t_int * (tol_pct / 100.0))), 10)
            dev_pos = model.NewIntVar(0, 100000, f"dp_{weight_pts}_{t_int}")
            dev_neg = model.NewIntVar(0, 100000, f"dn_{weight_pts}_{t_int}")
            model.Add(expr - t_int == dev_pos - dev_neg)

            # Excess outside acceptable range receives steeper penalty
            out_pos = model.NewIntVar(0, 100000, f"op_{weight_pts}_{t_int}")
            out_neg = model.NewIntVar(0, 100000, f"on_{weight_pts}_{t_int}")
            model.Add(out_pos >= dev_pos - tol_int)
            model.Add(out_neg >= dev_neg - tol_int)

            # Linearized penalty scaled relative to target
            base_unit = max(t_int, 1)
            # Soft penalty inside band + steep penalty outside band
            # Scale factor so total nutrition penalty maps cleanly to utility
            in_coeff_pos = max(1, int(round(weight_pts * 3500 / base_unit)))
            in_coeff_neg = max(1, int(round(weight_pts * 3500 * deficit_factor / base_unit)))
            out_coeff_pos = max(2, int(round(weight_pts * 14000 / base_unit)))
            out_coeff_neg = max(2, int(round(weight_pts * 15000 * deficit_factor / base_unit)))

            penalty_terms.append(in_coeff_pos * dev_pos + in_coeff_neg * dev_neg + out_coeff_pos * out_pos + out_coeff_neg * out_neg)

            if hard_band_mult is not None:
                hard_tol = int(round(t_int * (tol_pct / 100.0) * hard_band_mult))
                model.Add(dev_pos <= hard_tol)
                model.Add(dev_neg <= hard_tol)

        add_nutrient_penalty(cal_expr, nt.calories, nt.calorie_tolerance_pct, int(round(w_n * 380)), deficit_factor=1.35)
        add_nutrient_penalty(pro_expr, nt.protein_g, nt.protein_tolerance_pct, int(round(w_n * 320)), deficit_factor=1.50)
        add_nutrient_penalty(carb_expr, nt.carbs_g, nt.carbs_tolerance_pct, int(round(w_n * 150)), deficit_factor=1.10)
        add_nutrient_penalty(fat_expr, nt.fat_g, nt.fat_tolerance_pct, int(round(w_n * 120)), deficit_factor=1.10)
        if nt.fibre_g and nt.fibre_g > 0:
            add_nutrient_penalty(fib_expr, nt.fibre_g, nt.fibre_tolerance_pct, int(round(w_n * 80)), deficit_factor=1.20)

    # Budget utility term in objective
    budget_reward = []
    if user.spending_preference == "budget":
        # Lower cost rewarded
        b_coeff = max(1, int(round((w_b * 10000) / max(budget_int, 100))))
        budget_reward.append(-b_coeff * cost_expr)
    else:
        # Gentle affordability reward up to target ~80% of budget; overshoot penalized if relaxed
        over_budget = model.NewIntVar(0, 1000000, "over_budget")
        model.Add(over_budget >= cost_expr - budget_int)
        b_pen = max(2, int(round((w_b * 20000) / max(budget_int, 100))))
        b_save = max(1, int(round((w_b * 3500) / max(budget_int, 100))))
        budget_reward.append(-b_pen * over_budget - b_save * cost_expr)

    # Taste & Practicality terms + gentle deterministic tie-breaker with seed_offset
    taste_terms = []
    pract_terms = []
    week_rep_terms = []
    for key, var in x.items():
        opt = option_lookup[key]
        t_pts = int(round(opt.taste_score * w_t * 10000))
        p_pts = int(round(opt.practicality_score * w_p * 10000))
        # Deterministic micro-jitter when user asks for "Regenerate" with seed_offset > 0
        jitter = ((opt.recipe.id * 37 + seed_offset * 19) % 17) if seed_offset > 0 else 0
        taste_terms.append((t_pts + jitter) * var)
        pract_terms.append(p_pts * var)

        # Weekly repetition control (penalize repeating yesterday's or frequent recipes)
        if prev_day_recipe_ids and opt.recipe.id in prev_day_recipe_ids:
            week_rep_terms.append(-int(round(w_v * 4500)) * var)
        if weekly_recipe_counts and weekly_recipe_counts.get(opt.recipe.id, 0) > 0:
            cnt = weekly_recipe_counts[opt.recipe.id]
            week_rep_terms.append(-int(round(w_v * 3000 * cnt)) * var)

    # Variety utility terms: reward unique primary ingredients & cuisines within the day
    variety_terms = []
    for p_ing, vars_list in primary_vars.items():
        used_p = model.NewBoolVar(f"p_{abs(hash(p_ing)) % 100000}")
        model.AddMaxEquality(used_p, vars_list)
        variety_terms.append(int(round(w_v * 1800)) * used_p)

    for cuis, vars_list in cuisine_vars.items():
        used_c = model.NewBoolVar(f"c_{abs(hash(cuis)) % 100000}")
        model.AddMaxEquality(used_c, vars_list)
        variety_terms.append(int(round(w_v * 1200)) * used_c)

    model.Maximize(
        sum(taste_terms)
        + sum(pract_terms)
        + sum(variety_terms)
        + sum(week_rep_terms)
        + sum(budget_reward)
        - sum(penalty_terms)
    )

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 1.2
    solver.parameters.relative_gap_limit = 0.005
    solver.parameters.num_search_workers = 4
    status = solver.Solve(model)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    status_name = solver.StatusName(status)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return [], status_name, elapsed_ms

    chosen: list[dict] = []
    for slot in slots:
        opts = slot_candidates[slot.slot_key]
        for idx, opt in enumerate(opts):
            if solver.Value(x[(slot.slot_key, idx)]) == 1:
                chosen.append(
                    {
                        "slot": slot,
                        "recipe": opt.recipe,
                        "servings": opt.servings,
                        "is_locked": slot.slot_key in locked_items,
                        "calories": opt.calories,
                        "protein_g": opt.protein_g,
                        "carbs_g": opt.carbs_g,
                        "fat_g": opt.fat_g,
                        "fibre_g": opt.fibre_g,
                        "cost_inr": opt.cost_inr,
                        "prep_time_mins": opt.recipe.prep_time_mins,
                        "taste_score": opt.taste_score,
                        "practicality_score": opt.practicality_score,
                        "pantry_matches": opt.pantry_matches,
                    }
                )
                break

    return chosen, status_name, elapsed_ms


def build_plan_explanation(
    chosen_items: list[dict],
    eval_result: dict,
    user: UserProfile,
    solver_status: str,
    candidates_evaluated: int,
    solve_time_ms: float,
    num_days: int = 1,
) -> dict[str, Any]:
    """Generate transparent, data-backed explanation for 'Why PoshannAI selected this plan'."""
    totals = eval_result["totals"]
    nt = user.nutrition_target
    budget_limit = user.weekly_budget_inr if num_days == 7 else user.daily_budget_inr
    target_cal = (nt.calories * num_days) if nt else 2000 * num_days
    target_pro = (nt.protein_g * num_days) if nt else 75 * num_days

    cal_diff_pct = ((totals["calories"] - target_cal) / max(target_cal, 1)) * 100.0
    pro_diff_pct = ((totals["protein_g"] - target_pro) / max(target_pro, 1)) * 100.0

    pantry_items = sorted({p for item in chosen_items for p in item.get("pantry_matches", [])})
    cuisines = sorted({item["recipe"].cuisine for item in chosen_items})
    unique_recipes = len({item["recipe"].id for item in chosen_items})

    compromises: list[str] = []
    if abs(cal_diff_pct) > (nt.calorie_tolerance_pct if nt else 12):
        direction = "above" if cal_diff_pct > 0 else "below"
        compromises.append(
            f"Calories landed {abs(cal_diff_pct):.1f}% {direction} target ({totals['calories']:.0f} vs {target_cal:.0f} kcal) to satisfy budget and dietary constraints."
        )
    if pro_diff_pct < -(nt.protein_tolerance_pct if nt else 18):
        compromises.append(
            f"Protein is {abs(pro_diff_pct):.1f}% below target ({totals['protein_g']:.1f}g vs {target_pro:.1f}g) due to cost or ingredient limits."
        )
    if totals["cost_inr"] > budget_limit:
        compromises.append(
            f"Relaxed budget allowed ₹{totals['cost_inr']:.2f} vs ₹{budget_limit:.2f} target to maintain nutritional adequacy."
        )

    fav_hits = [
        item["recipe"].name
        for item in chosen_items
        if item["taste_score"] >= 0.65
    ]

    scope_label = "7-day weekly schedule" if num_days == 7 else "daily schedule"
    return {
        "headline": f"Balanced {scope_label} achieving {eval_result['utility_score'] * 100:.1f}% overall utility",
        "summary": (
            f"OR-Tools CP-SAT evaluated {candidates_evaluated} slot-serving combinations in {solve_time_ms:.1f} ms "
            f"({solver_status}) to select {unique_recipes} distinct recipes across {len(cuisines)} Indian cuisines."
        ),
        "nutrition_reasoning": (
            f"Delivers {totals['calories']:.0f} kcal (target {target_cal:.0f} kcal, {cal_diff_pct:+.1f}%) and "
            f"{totals['protein_g']:.1f}g protein (target {target_pro:.1f}g, {pro_diff_pct:+.1f}%) with "
            f"{totals['carbs_g']:.1f}g carbs, {totals['fat_g']:.1f}g fat, and {totals['fibre_g']:.1f}g fibre "
            f"(Nutrition score: {eval_result['nutrition_score']:.2f})."
        ),
        "budget_reasoning": (
            f"Estimated total cost is ₹{totals['cost_inr']:.2f} against your ₹{budget_limit:.2f} limit "
            f"({(totals['cost_inr'] / max(budget_limit, 1)) * 100:.0f}% utilization, Budget score: {eval_result['budget_score']:.2f})."
        ),
        "taste_reasoning": (
            f"Weighted taste score is {eval_result['taste_score']:.2f}. "
            + (
                f"Prioritized higher-rated/favourite matches including {', '.join(fav_hits[:3])}."
                if fav_hits
                else "Balanced neutral taste baselines with preferred cuisines and spice profile."
            )
        ),
        "variety_reasoning": (
            f"Variety score is {eval_result['variety_score']:.2f} across {', '.join(cuisines)} cuisines "
            f"with {unique_recipes} unique dishes and diverse primary ingredients."
        ),
        "practicality_reasoning": (
            f"Practicality score is {eval_result['practicality_score']:.2f} (all recipes <= {user.max_prep_time_mins} mins prep)"
            + (f", utilizing {len(pantry_items)} pantry staples ({', '.join(pantry_items[:5])})." if pantry_items else ".")
        ),
        "compromises": compromises,
        "pantry_utilized": pantry_items,
        "solver_status": solver_status,
        "candidates_evaluated": candidates_evaluated,
        "solve_time_ms": solve_time_ms,
        "weights_used": eval_result["weights_used"],
    }


def optimize_daily_plan(
    db: Session,
    user: UserProfile,
    locked_meals: list[PlannedMeal] | None = None,
    seed_offset: int = 0,
    exclude_slot_recipe: tuple[str, int] | None = None,
    prev_day_recipe_ids: set[int] | None = None,
    weekly_recipe_counts: dict[int, int] | None = None,
) -> dict:
    """
    Generate an optimal daily schedule for all enabled meal slots using OR-Tools CP-SAT.
    Preserves any locked_meals verbatim and optimizes remaining slots around them.
    """
    slots = [s for s in (user.meal_slots or []) if s.is_enabled]
    slots.sort(key=lambda s: s.slot_order)
    if not slots:
        raise InfeasiblePlanError(
            "No meal slots are enabled.",
            ["At least 3 meal slots must be enabled."],
            ["Enable Breakfast, Lunch, and Dinner in Preferences."],
        )

    all_recipes = (
        db.query(Recipe)
        .options(joinedload(Recipe.nutrition), joinedload(Recipe.ingredients).joinedload(RecipeIngredient.ingredient))
        .all()
    )
    eligible_recipes, filter_stats = filter_eligible_recipes(all_recipes, user)
    taste_map = get_user_taste_map(db, user.id, eligible_recipes)
    pantry_map = get_usable_pantry_map(db, user.id)

    locked_map: dict[str, PlannedMeal] = {lm.slot_key: lm for lm in (locked_meals or [])}
    slot_candidates: dict[str, list[CandidateOption]] = {}
    candidates_evaluated = 0

    for slot in slots:
        if slot.slot_key in locked_map:
            lm = locked_map[slot.slot_key]
            rec = next((r for r in all_recipes if r.id == lm.recipe_id), lm.recipe)
            scaled = scale_recipe_nutrition(rec, lm.servings)
            t_score = taste_map.get(rec.id, (0.50, {}))[0]
            p_score, p_matches, p_ratio = compute_practicality_score(rec, user, pantry_map)
            slot_candidates[slot.slot_key] = [
                CandidateOption(
                    recipe=rec,
                    servings=lm.servings,
                    calories=scaled["calories"],
                    protein_g=scaled["protein_g"],
                    carbs_g=scaled["carbs_g"],
                    fat_g=scaled["fat_g"],
                    fibre_g=scaled["fibre_g"],
                    cost_inr=scaled["cost_inr"],
                    taste_score=t_score,
                    practicality_score=p_score,
                    pantry_matches=p_matches,
                    pantry_bonus=p_ratio,
                )
            ]
        else:
            excl = {exclude_slot_recipe[1]} if (exclude_slot_recipe and exclude_slot_recipe[0] == slot.slot_key) else None
            opts = _build_candidates_for_slot(slot, eligible_recipes, user, taste_map, pantry_map, exclude_recipe_ids=excl)
            if not opts and excl:
                # Fallback if excluding current recipe leaves zero alternatives
                opts = _build_candidates_for_slot(slot, eligible_recipes, user, taste_map, pantry_map, exclude_recipe_ids=None)
            slot_candidates[slot.slot_key] = opts
            candidates_evaluated += len(opts)

    if any(not slot_candidates[s.slot_key] for s in slots):
        raise _diagnose_infeasibility(
            db, user, slots, slot_candidates, all_recipes, filter_stats, locked_map, user.daily_budget_inr
        )

    chosen, status_name, solve_ms = _solve_single_day_cpsat(
        slots=slots,
        slot_candidates=slot_candidates,
        user=user,
        locked_items=locked_map,
        seed_offset=seed_offset,
        prev_day_recipe_ids=prev_day_recipe_ids,
        weekly_recipe_counts=weekly_recipe_counts,
    )

    if not chosen:
        raise _diagnose_infeasibility(
            db, user, slots, slot_candidates, all_recipes, filter_stats, locked_map, user.daily_budget_inr
        )

    eval_res = evaluate_schedule_utility(chosen, user, num_days=1)
    explanation = build_plan_explanation(
        chosen_items=chosen,
        eval_result=eval_res,
        user=user,
        solver_status=status_name,
        candidates_evaluated=candidates_evaluated,
        solve_time_ms=solve_ms,
        num_days=1,
    )
    return {
        "chosen": chosen,
        "evaluation": eval_res,
        "explanation": explanation,
    }


def optimize_weekly_plan(
    db: Session,
    user: UserProfile,
    locked_meals_by_day: dict[int, list[PlannedMeal]] | None = None,
    seed_offset: int = 0,
) -> dict:
    """
    Generate a 7-day Monday-Sunday meal plan respecting:
    - Daily nutritional targets
    - Weekly budget (with dynamic remaining-budget pacing across days)
    - Meal repetition control (adjacent day avoidance + weekly frequency penalty)
    - Locked meals & locked days
    """
    locked_meals_by_day = locked_meals_by_day or {}
    all_chosen: list[dict] = []
    prev_day_ids: set[int] = set()
    weekly_counts: dict[int, int] = {}
    remaining_weekly_budget = float(user.weekly_budget_inr)
    total_candidates = 0
    total_solve_ms = 0.0
    statuses: list[str] = []

    slots = [s for s in (user.meal_slots or []) if s.is_enabled]
    slots.sort(key=lambda s: s.slot_order)
    all_recipes = (
        db.query(Recipe)
        .options(joinedload(Recipe.nutrition), joinedload(Recipe.ingredients).joinedload(RecipeIngredient.ingredient))
        .all()
    )
    eligible_recipes, filter_stats = filter_eligible_recipes(all_recipes, user)
    taste_map = get_user_taste_map(db, user.id, eligible_recipes)
    pantry_map = get_usable_pantry_map(db, user.id)

    for day_idx, day_name in enumerate(DAYS_OF_WEEK):
        days_left = 7 - day_idx
        paced_daily_budget = min(user.daily_budget_inr * 1.15, remaining_weekly_budget / max(days_left, 1) * 1.08)
        # Ensure paced budget doesn't drop below daily budget if weekly budget >= 7 * daily budget
        if user.weekly_budget_inr >= user.daily_budget_inr * 7:
            paced_daily_budget = user.daily_budget_inr

        locked_for_day = {lm.slot_key: lm for lm in locked_meals_by_day.get(day_idx, [])}
        slot_candidates: dict[str, list[CandidateOption]] = {}
        for slot in slots:
            if slot.slot_key in locked_for_day:
                lm = locked_for_day[slot.slot_key]
                rec = next((r for r in all_recipes if r.id == lm.recipe_id), lm.recipe)
                scaled = scale_recipe_nutrition(rec, lm.servings)
                t_score = taste_map.get(rec.id, (0.50, {}))[0]
                p_score, p_matches, p_ratio = compute_practicality_score(rec, user, pantry_map)
                slot_candidates[slot.slot_key] = [
                    CandidateOption(
                        recipe=rec,
                        servings=lm.servings,
                        calories=scaled["calories"],
                        protein_g=scaled["protein_g"],
                        carbs_g=scaled["carbs_g"],
                        fat_g=scaled["fat_g"],
                        fibre_g=scaled["fibre_g"],
                        cost_inr=scaled["cost_inr"],
                        taste_score=t_score,
                        practicality_score=p_score,
                        pantry_matches=p_matches,
                        pantry_bonus=p_ratio,
                    )
                ]
            else:
                opts = _build_candidates_for_slot(slot, eligible_recipes, user, taste_map, pantry_map)
                slot_candidates[slot.slot_key] = opts
                total_candidates += len(opts)

        if any(not slot_candidates[s.slot_key] for s in slots):
            raise _diagnose_infeasibility(
                db, user, slots, slot_candidates, all_recipes, filter_stats, locked_for_day, paced_daily_budget
            )

        day_chosen, status_name, solve_ms = _solve_single_day_cpsat(
            slots=slots,
            slot_candidates=slot_candidates,
            user=user,
            locked_items=locked_for_day,
            budget_override=paced_daily_budget,
            seed_offset=seed_offset + day_idx,
            prev_day_recipe_ids=prev_day_ids,
            weekly_recipe_counts=weekly_counts,
        )
        # Fallback to full remaining budget if tight pacing caused infeasibility on a late day
        if not day_chosen and remaining_weekly_budget > paced_daily_budget:
            day_chosen, status_name, solve_ms = _solve_single_day_cpsat(
                slots=slots,
                slot_candidates=slot_candidates,
                user=user,
                locked_items=locked_for_day,
                budget_override=remaining_weekly_budget,
                seed_offset=seed_offset + day_idx,
                prev_day_recipe_ids=prev_day_ids,
                weekly_recipe_counts=weekly_counts,
            )

        if not day_chosen:
            raise _diagnose_infeasibility(
                db, user, slots, slot_candidates, all_recipes, filter_stats, locked_for_day, paced_daily_budget
            )

        statuses.append(status_name)
        total_solve_ms += solve_ms
        day_cost = sum(i["cost_inr"] for i in day_chosen)
        remaining_weekly_budget = max(0.0, remaining_weekly_budget - day_cost)

        prev_day_ids = set()
        for item in day_chosen:
            item["day_index"] = day_idx
            item["day_name"] = day_name
            all_chosen.append(item)
            rid = item["recipe"].id
            prev_day_ids.add(rid)
            weekly_counts[rid] = weekly_counts.get(rid, 0) + 1

    eval_res = evaluate_schedule_utility(all_chosen, user, num_days=7)
    overall_status = "OPTIMAL" if all(s == "OPTIMAL" for s in statuses) else "FEASIBLE"
    explanation = build_plan_explanation(
        chosen_items=all_chosen,
        eval_result=eval_res,
        user=user,
        solver_status=overall_status,
        candidates_evaluated=total_candidates,
        solve_time_ms=round(total_solve_ms, 2),
        num_days=7,
    )
    return {
        "chosen": all_chosen,
        "evaluation": eval_res,
        "explanation": explanation,
    }
