"""Smart Grocery Planner service: aggregates plan ingredients, deducts usable pantry stock, and exports CSV."""
import csv
import io
from sqlalchemy.orm import Session, joinedload

from app.models import (
    Ingredient,
    MealPlan,
    PlannedMeal,
    Recipe,
    RecipeIngredient,
    ShoppingList,
    ShoppingListItem,
)
from app.services.optimizer import get_usable_pantry_map


def generate_shopping_list_for_plan(
    db: Session,
    user_id: int,
    plan: MealPlan,
) -> ShoppingList:
    """
    Aggregate all ingredients across a daily or weekly MealPlan,
    deduct non-expired pantry inventory, and persist a ShoppingList.
    """
    meals = (
        db.query(PlannedMeal)
        .options(
            joinedload(PlannedMeal.recipe)
            .joinedload(Recipe.ingredients)
            .joinedload(RecipeIngredient.ingredient)
            .joinedload(Ingredient.price)
        )
        .filter(PlannedMeal.plan_id == plan.id)
        .all()
    )

    pantry_map = get_usable_pantry_map(db, user_id)

    agg: dict[int, dict] = {}
    for meal in meals:
        rec = meal.recipe
        if not rec:
            continue
        base_servings = max(float(rec.servings or 1.0), 0.1)
        scale = float(meal.servings) / base_servings
        for ri in (rec.ingredients or []):
            ing = ri.ingredient
            if not ing:
                continue
            req_g = float(ri.quantity_grams) * scale
            if ing.id not in agg:
                price_100g = ing.price.price_per_100g_inr if ing.price else 10.0
                agg[ing.id] = {
                    "ingredient_id": ing.id,
                    "ingredient_name": ing.name,
                    "category": ing.category,
                    "required_grams": 0.0,
                    "price_per_100g": price_100g,
                }
            agg[ing.id]["required_grams"] += req_g

    # Check if an existing shopping list for this plan already exists; preserve purchased flags & manual items
    existing = (
        db.query(ShoppingList)
        .options(joinedload(ShoppingList.items))
        .filter(ShoppingList.user_id == user_id, ShoppingList.plan_id == plan.id)
        .first()
    )

    purchased_lookup: dict[int, bool] = {}
    manual_items: list[ShoppingListItem] = []
    if existing:
        for item in existing.items:
            if item.is_manual:
                manual_items.append(item)
            elif item.ingredient_id is not None:
                purchased_lookup[item.ingredient_id] = item.is_purchased
        # Remove auto-generated items before rebuilding
        for item in list(existing.items):
            if not item.is_manual:
                db.delete(item)
        db.flush()
        shopping_list = existing
    else:
        shopping_list = ShoppingList(
            user_id=user_id,
            plan_id=plan.id,
            title=f"Grocery List — {plan.title}",
            scope=plan.plan_type,
        )
        db.add(shopping_list)
        db.flush()

    for ing_id, entry in sorted(agg.items(), key=lambda kv: (kv[1]["category"], kv[1]["ingredient_name"])):
        req_g = round(entry["required_grams"], 1)
        pantry_g = round(float(pantry_map.get(ing_id, {}).get("quantity_grams", 0.0)), 1)
        to_buy_g = round(max(0.0, req_g - pantry_g), 1)
        est_cost = round((to_buy_g / 100.0) * entry["price_per_100g"], 2)

        db.add(
            ShoppingListItem(
                shopping_list_id=shopping_list.id,
                ingredient_id=ing_id,
                ingredient_name=entry["ingredient_name"],
                category=entry["category"],
                required_grams=req_g,
                pantry_grams=pantry_g,
                to_buy_grams=to_buy_g,
                estimated_cost_inr=est_cost,
                is_purchased=purchased_lookup.get(ing_id, False),
                is_manual=False,
            )
        )

    db.commit()
    db.refresh(shopping_list)
    return shopping_list


def export_shopping_list_csv(shopping_list: ShoppingList) -> str:
    """Export shopping list items to downloadable CSV text."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "Category",
        "Ingredient",
        "Required (g/ml)",
        "In Pantry (g/ml)",
        "To Buy (g/ml)",
        "Estimated Price (INR)",
        "Status",
        "Type",
    ])
    for item in sorted(shopping_list.items, key=lambda x: (x.category, x.ingredient_name)):
        writer.writerow([
            item.category,
            item.ingredient_name,
            f"{item.required_grams:.1f}",
            f"{item.pantry_grams:.1f}",
            f"{item.to_buy_grams:.1f}",
            f"{item.estimated_cost_inr:.2f}",
            "Purchased" if item.is_purchased else "Pending",
            "Manual" if item.is_manual else "Planned",
        ])
    return buf.getvalue()
