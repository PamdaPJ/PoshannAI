"""End-to-end API and SQLite persistence tests across all core workflows."""
from datetime import datetime, timedelta, timezone


def test_profile_and_slot_persistence(client):
    r = client.get("/api/profile")
    assert r.status_code == 200
    profile = r.json()
    assert profile["currency"] == "INR"
    assert len(profile["meal_slots"]) >= 5

    upd = client.put(
        "/api/profile",
        json={
            "name": "Priya Nair",
            "daily_budget_inr": 360,
            "allergies": ["peanut"],
            "dietary_restriction": {"dietary_pattern": "eggetarian", "custom_exclusions_json": [], "relaxed_budget": False},
        },
    )
    assert upd.status_code == 200
    assert upd.json()["name"] == "Priya Nair"
    assert upd.json()["allergies"][0]["allergen_name"] == "peanut"

    # Verify reload from DB returns saved values
    r2 = client.get("/api/profile")
    assert r2.json()["name"] == "Priya Nair"
    assert r2.json()["daily_budget_inr"] == 360


def test_daily_plan_lifecycle_portion_lock_replace_consume(client):
    gen = client.post("/api/plans/daily/generate", json={})
    assert gen.status_code == 200
    plan = gen.json()
    assert len(plan["meals"]) >= 5
    first_meal = plan["meals"][0]
    initial_cals = plan["total_calories"]

    # Adjust portion and verify immediate recalculation
    new_servings = 1.5 if first_meal["servings"] != 1.5 else 0.75
    adj = client.patch(f"/api/plans/meals/{first_meal['id']}/portion", json={"servings": new_servings})
    assert adj.status_code == 200
    updated_plan = adj.json()
    assert updated_plan["total_calories"] != initial_cals

    # Lock meal
    lock_resp = client.patch(f"/api/plans/meals/{first_meal['id']}/lock")
    assert lock_resp.status_code == 200
    assert any(m["id"] == first_meal["id"] and m["is_locked"] for m in lock_resp.json()["meals"])

    # Replace second meal intelligently
    second_meal = plan["meals"][1]
    rep = client.post(f"/api/plans/meals/{second_meal['id']}/replace", json={"reoptimize_rest": False})
    assert rep.status_code == 200
    rep_meal = next(m for m in rep.json()["meals"] if m["id"] == second_meal["id"])
    assert rep_meal["recipe_id"] != second_meal["recipe_id"]

    # Mark first meal as consumed
    cons = client.post(f"/api/plans/meals/{first_meal['id']}/consume", json={})
    assert cons.status_code == 200
    assert cons.json()["calories"] > 0

    # Analytics reflects both planned and consumed
    ana = client.get("/api/analytics/dashboard")
    assert ana.status_code == 200
    assert ana.json()["planned_daily"]["calories"] > 0
    assert ana.json()["consumed_today"]["meals_logged"] >= 1


def test_weekly_plan_pantry_and_grocery_deduction(client):
    w_gen = client.post("/api/plans/weekly/generate", json={})
    assert w_gen.status_code == 200
    w_plan = w_gen.json()
    assert len(w_plan["meals"]) >= 35  # 7 days * 5 slots

    # Regenerate Tuesday (day_index=1)
    regen_day = client.post(f"/api/plans/weekly/{w_plan['id']}/regenerate-day/1")
    assert regen_day.status_code == 200

    # Sync weekly grocery list and verify pantry deduction + CSV export
    groc = client.get("/api/grocery?scope=weekly")
    assert groc.status_code == 200
    g_data = groc.json()
    assert len(g_data["items"]) > 0
    assert any(item["pantry_grams"] > 0 for item in g_data["items"])

    csv_resp = client.get(f"/api/grocery/{g_data['id']}/csv")
    assert csv_resp.status_code == 200
    assert "Ingredient,Required" in csv_resp.text


def test_recipe_creation_ingredient_price_update_and_history(client):
    ings = client.get("/api/ingredients").json()
    ing_id = ings[0]["id"]

    # Create custom recipe
    cr = client.post(
        "/api/recipes",
        json={
            "name": "Custom Oats Bowl Test",
            "description": "Quick custom oats test recipe",
            "meal_category": "breakfast",
            "eligible_slots": ["breakfast"],
            "cuisine": "Pan-Indian",
            "servings": 1.0,
            "serving_label": "1 bowl",
            "cooking_yield_factor": 1.0,
            "prep_time_mins": 5,
            "cook_time_mins": 5,
            "difficulty": "easy",
            "spice_level": "mild",
            "equipment": ["saucepan"],
            "primary_ingredient": "Oats",
            "food_group": "Whole Grain",
            "instructions": ["Cook and serve."],
            "image_key": "oats",
            "ingredients": [{"ingredient_id": ing_id, "quantity_grams": 100.0, "display_quantity": "100g"}],
        },
    )
    assert cr.status_code == 201
    created_recipe = cr.json()
    assert created_recipe["nutrition"]["calories_per_serving"] > 0

    # Update ingredient price -> recipe cost updates automatically
    old_cost = created_recipe["nutrition"]["estimated_cost_per_serving_inr"]
    upd_ing = client.put(f"/api/ingredients/{ing_id}", json={"price_per_100g_inr": 99.0})
    assert upd_ing.status_code == 200
    refetched = client.get(f"/api/recipes/{created_recipe['id']}").json()
    assert refetched["nutrition"]["estimated_cost_per_serving_inr"] != old_cost

    # Add rating & check history
    rat = client.post("/api/ratings", json={"recipe_id": created_recipe["id"], "rating": 5, "feedback": "Great", "was_consumed": True})
    assert rat.status_code == 201

    hist = client.get("/api/plans/history")
    assert hist.status_code == 200
    assert len(hist.json()["events"]) >= 1
