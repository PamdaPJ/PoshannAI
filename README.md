# PoshannAI — Intelligent Personal Diet & Meal Planning Platform

PoshannAI is a local-first, full-stack intelligent nutrition and meal-planning application powered by a **utility-based optimization engine (Google OR-Tools CP-SAT)**. It designs personalized daily and 7-day weekly Indian meal schedules by mathematically balancing nutritional targets, affordability (INR), learned taste preferences, variety, and cooking practicality.

---

## Core Architecture

- **Backend (`backend/`)**: FastAPI, Pydantic v2, SQLAlchemy 2.x, SQLite (`backend/data/poshann.db`), NumPy, Pandas, Google OR-Tools CP-SAT.
- **Frontend (`frontend/`)**: React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons, Recharts, React Router.
- **Database**: Normalized 20-table relational SQLite schema with foreign keys enabled (`PRAGMA foreign_keys=ON`), automatic initialization, and demo dataset seeding.

### Utility-Based Optimization Engine (`backend/app/services/optimizer.py`)

PoshannAI evaluates feasible schedules using a configurable 5-component utility model:

$$U = w_N \cdot N + w_B \cdot B + w_T \cdot T + w_V \cdot V + w_P \cdot P$$

| Component | Default Weight | What It Evaluates |
|---|---:|---|
| **Nutrition (N)** | 45% | Piecewise asymmetric deviation penalties across Calories, Protein, Carbs, Fat, and Fibre within configurable tolerance bands |
| **Budget (B)** | 20% | Hard daily/weekly spending constraints (unless Relaxed Budget is enabled) and affordability balance |
| **Taste (T)** | 20% | Recency-weighted moving average (WMA) of user 1–5 star ratings, favourite/disliked ingredients, cuisines, and spice preference (neutral `0.50` for unrated) |
| **Variety (V)** | 10% | Uniqueness across recipes, primary ingredients, cuisines, food groups, and weekly non-repetition controls |
| **Practicality (P)** | 5% | Total prep/cook time, difficulty, equipment count, and non-expired pantry stock prioritization (boosting ingredients expiring within 5 days) |

Hard constraints (allergies, vegan/vegetarian/eggetarian/jain-friendly/non-vegetarian classification, custom exclusions, prep-time limits, and locked meals) are strictly enforced in the backend and never silently violated. When no feasible plan exists, the engine diagnoses conflicting constraints and suggests concrete relaxations.

---

## Nutritional Data Sources & Safety Disclaimer

- Ingredient nutritional values reference the **Indian Food Composition Tables (IFCT 2017)** and **USDA FoodData Central** where verified (`ifct_verified` / `usda_verified`), while estimated composite spice blends and market prices are explicitly tagged as `estimated`.
- Ingredient prices in INR per 100g are editable in **Recipe Library → Ingredients & Prices** and automatically recalculate recipe costs.
- **Disclaimer**: PoshannAI is an informational meal-planning tool, not a medical device or substitute for a registered dietitian or physician. Automated equations (Mifflin-St Jeor) include explicit cautions for minors (<18), pregnancy/lactation, extreme calorie targets, and medical conditions.

---

## Quick Start

### Option 1: Convenient Startup Script (Windows)

```powershell
.\start_dev.ps1
```
(Or double-click `start_dev.bat`.)

This starts:
- Backend FastAPI server at `http://127.0.0.1:8000` (API docs at `http://127.0.0.1:8000/docs`)
- Frontend Vite dev server at `http://localhost:5173`

### Option 2: Manual Setup

#### 1. Backend

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

#### 2. Frontend

```powershell
cd frontend
npm install
npm run dev
```

---

## Running Tests & Build Verification

### Backend Tests (`pytest`)

```powershell
backend\.venv\Scripts\python.exe -m pytest backend\tests -v
```

Covers:
- Ingredient-wise, recipe-wise, serving-size scaling, daily/weekly totals, and Mifflin-St Jeor guardrails
- Utility scoring (`N, B, T, V, P` and weighted `U`)
- Hard allergy, dietary (`vegan`, `vegetarian`, `jain_friendly`), budget, and prep-time enforcement
- OR-Tools CP-SAT daily optimization, weekly 7-day optimization, locked meals, intelligent meal replacement, and infeasibility diagnosis
- Taste preference learning from ratings and pantry expiry exclusions
- Full API and SQLite persistence across sessions

### Frontend Production Build

```powershell
cd frontend
npm run build
```
