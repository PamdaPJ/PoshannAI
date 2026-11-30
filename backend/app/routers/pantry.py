"""Pantry management endpoints with expiry warnings."""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Ingredient, PantryInventory
from app.routers.helpers import get_active_user
from app.schemas import PantryItemCreateRequest, PantryItemOut, PantryItemUpdateRequest

router = APIRouter(prefix="/api/pantry", tags=["Pantry"])


def _serialize_pantry_item(item: PantryInventory) -> dict:
    today = datetime.now(timezone.utc).date()
    days_left = None
    exp_status = "ok"
    if item.expiry_date:
        try:
            exp_d = datetime.fromisoformat(item.expiry_date).date()
            days_left = (exp_d - today).days
            if days_left < 0:
                exp_status = "expired"
            elif days_left <= 5:
                exp_status = "expiring_soon"
        except ValueError:
            pass
    return {
        "id": item.id,
        "ingredient_id": item.ingredient_id,
        "ingredient_name": item.ingredient.name if item.ingredient else "",
        "category": item.ingredient.category if item.ingredient else "",
        "quantity": item.quantity,
        "unit": item.unit,
        "quantity_grams": item.quantity_grams,
        "expiry_date": item.expiry_date,
        "estimated_price_inr": item.estimated_price_inr,
        "expiry_status": exp_status,
        "days_until_expiry": days_left,
        "updated_at": item.updated_at,
    }


@router.get("", response_model=list[PantryItemOut])
def list_pantry(db: Session = Depends(get_db)):
    user = get_active_user(db)
    items = (
        db.query(PantryInventory)
        .options(joinedload(PantryInventory.ingredient))
        .filter(PantryInventory.user_id == user.id)
        .order_by(PantryInventory.expiry_date.asc().nullslast(), PantryInventory.id.desc())
        .all()
    )
    return [_serialize_pantry_item(i) for i in items]


@router.post("", response_model=PantryItemOut, status_code=201)
def add_pantry_item(payload: PantryItemCreateRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)
    ing = db.query(Ingredient).options(joinedload(Ingredient.price)).filter(Ingredient.id == payload.ingredient_id).first()
    if not ing:
        raise HTTPException(status_code=404, detail="Ingredient not found.")

    grams_mult = ing.grams_per_unit if payload.unit == "pcs" and ing.default_unit == "pcs" else 1.0
    qty_grams = round(payload.quantity * grams_mult, 1)
    est_price = payload.estimated_price_inr
    if est_price is None and ing.price:
        est_price = round((qty_grams / 100.0) * ing.price.price_per_100g_inr, 2)

    existing = (
        db.query(PantryInventory)
        .filter(PantryInventory.user_id == user.id, PantryInventory.ingredient_id == ing.id)
        .first()
    )
    if existing:
        existing.quantity = round(existing.quantity + payload.quantity, 1)
        existing.quantity_grams = round(existing.quantity_grams + qty_grams, 1)
        existing.unit = payload.unit
        if payload.expiry_date:
            existing.expiry_date = payload.expiry_date
        if est_price is not None:
            existing.estimated_price_inr = est_price
        db.commit()
        db.refresh(existing)
        return _serialize_pantry_item(existing)

    item = PantryInventory(
        user_id=user.id,
        ingredient_id=ing.id,
        quantity=payload.quantity,
        unit=payload.unit,
        quantity_grams=qty_grams,
        expiry_date=payload.expiry_date,
        estimated_price_inr=est_price,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    item.ingredient = ing
    return _serialize_pantry_item(item)


@router.put("/{item_id}", response_model=PantryItemOut)
def update_pantry_item(item_id: int, payload: PantryItemUpdateRequest, db: Session = Depends(get_db)):
    user = get_active_user(db)
    item = (
        db.query(PantryInventory)
        .options(joinedload(PantryInventory.ingredient))
        .filter(PantryInventory.id == item_id, PantryInventory.user_id == user.id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Pantry item not found.")

    if payload.unit is not None:
        item.unit = payload.unit
    if payload.quantity is not None:
        item.quantity = payload.quantity
        grams_mult = (
            item.ingredient.grams_per_unit
            if (item.ingredient and item.unit == "pcs" and item.ingredient.default_unit == "pcs")
            else 1.0
        )
        item.quantity_grams = round(payload.quantity * grams_mult, 1)
    if payload.expiry_date is not None:
        item.expiry_date = payload.expiry_date or None
    if payload.estimated_price_inr is not None:
        item.estimated_price_inr = payload.estimated_price_inr

    db.commit()
    db.refresh(item)
    return _serialize_pantry_item(item)


@router.delete("/{item_id}")
def delete_pantry_item(item_id: int, db: Session = Depends(get_db)):
    user = get_active_user(db)
    item = db.query(PantryInventory).filter(PantryInventory.id == item_id, PantryInventory.user_id == user.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Pantry item not found.")
    db.delete(item)
    db.commit()
    return {"deleted": True, "item_id": item_id}
