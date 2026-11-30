"""Smart Grocery Planner endpoints."""
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import MealPlan, ShoppingList, ShoppingListItem
from app.routers.helpers import get_active_user
from app.schemas import ManualGroceryItemRequest, ShoppingListOut
from app.services.grocery import export_shopping_list_csv, generate_shopping_list_for_plan

router = APIRouter(prefix="/api/grocery", tags=["Grocery"])


def _serialize_shopping_list(sl: ShoppingList) -> dict:
    items = sorted(sl.items or [], key=lambda x: (x.category, x.ingredient_name))
    total_cost = round(sum(i.estimated_cost_inr for i in items), 2)
    return {
        "id": sl.id,
        "plan_id": sl.plan_id,
        "title": sl.title,
        "scope": sl.scope,
        "created_at": sl.created_at,
        "total_estimated_cost_inr": total_cost,
        "items": items,
    }


@router.get("", response_model=ShoppingListOut | None)
def get_grocery_list(scope: str = Query("weekly", pattern="^(daily|weekly)$"), db: Session = Depends(get_db)):
    user = get_active_user(db)
    plan = (
        db.query(MealPlan)
        .filter(MealPlan.user_id == user.id, MealPlan.plan_type == scope, MealPlan.status == "active")
        .order_by(MealPlan.id.desc())
        .first()
    )
    if not plan:
        return None
    sl = generate_shopping_list_for_plan(db, user.id, plan)
    sl_loaded = db.query(ShoppingList).options(joinedload(ShoppingList.items)).filter(ShoppingList.id == sl.id).first()
    return _serialize_shopping_list(sl_loaded)


@router.post("/sync", response_model=ShoppingListOut)
def sync_grocery_list(scope: str = Query("weekly", pattern="^(daily|weekly)$"), db: Session = Depends(get_db)):
    user = get_active_user(db)
    plan = (
        db.query(MealPlan)
        .filter(MealPlan.user_id == user.id, MealPlan.plan_type == scope, MealPlan.status == "active")
        .order_by(MealPlan.id.desc())
        .first()
    )
    if not plan:
        raise HTTPException(status_code=404, detail=f"No active {scope} meal plan found to generate groceries from.")
    sl = generate_shopping_list_for_plan(db, user.id, plan)
    sl_loaded = db.query(ShoppingList).options(joinedload(ShoppingList.items)).filter(ShoppingList.id == sl.id).first()
    return _serialize_shopping_list(sl_loaded)


@router.patch("/items/{item_id}")
def toggle_grocery_item(item_id: int, db: Session = Depends(get_db)):
    item = db.query(ShoppingListItem).filter(ShoppingListItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Grocery item not found.")
    item.is_purchased = not item.is_purchased
    db.commit()
    return {"id": item.id, "is_purchased": item.is_purchased}


@router.post("/{list_id}/items", response_model=ShoppingListOut)
def add_manual_grocery_item(list_id: int, payload: ManualGroceryItemRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)
    sl = db.query(ShoppingList).filter(ShoppingList.id == list_id, ShoppingList.user_id == user.id).first()
    if not sl:
        raise HTTPException(status_code=404, detail="Shopping list not found.")
    db.add(
        ShoppingListItem(
            shopping_list_id=sl.id,
            ingredient_id=None,
            ingredient_name=payload.ingredient_name.strip(),
            category=payload.category.strip(),
            required_grams=payload.to_buy_grams,
            pantry_grams=0.0,
            to_buy_grams=payload.to_buy_grams,
            estimated_cost_inr=payload.estimated_cost_inr,
            is_purchased=False,
            is_manual=True,
        )
    )
    db.commit()
    sl_loaded = db.query(ShoppingList).options(joinedload(ShoppingList.items)).filter(ShoppingList.id == sl.id).first()
    return _serialize_shopping_list(sl_loaded)


@router.delete("/items/{item_id}")
def delete_grocery_item(item_id: int, db: Session = Depends(get_db)):
    item = db.query(ShoppingListItem).filter(ShoppingListItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Grocery item not found.")
    db.delete(item)
    db.commit()
    return {"deleted": True, "item_id": item_id}


@router.get("/{list_id}/csv")
def download_grocery_csv(list_id: int, db: Session = Depends(get_db)):
    user = get_active_user(db)
    sl = (
        db.query(ShoppingList)
        .options(joinedload(ShoppingList.items))
        .filter(ShoppingList.id == list_id, ShoppingList.user_id == user.id)
        .first()
    )
    if not sl:
        raise HTTPException(status_code=404, detail="Shopping list not found.")
    csv_text = export_shopping_list_csv(sl)
    return PlainTextResponse(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="poshannai-grocery-{sl.scope}.csv"'},
    )
