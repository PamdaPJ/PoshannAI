"""Application configuration and nutritional safety constants."""
from pathlib import Path
from pydantic_settings import BaseSettings

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    app_name: str = "PoshannAI"
    app_version: str = "1.0.0"
    database_url: str = f"sqlite:///{(DATA_DIR / 'poshann.db').as_posix()}"
    default_currency: str = "INR"
    min_safe_calories_female: int = 1200
    min_safe_calories_male: int = 1500
    min_safe_calories_general: int = 1200
    max_safe_calories: int = 4500


settings = Settings()

MEDICAL_SAFETY_DISCLAIMER = (
    "PoshannAI provides informational meal-planning estimates based on standard equations and "
    "food composition references (including IFCT and estimated values). It is NOT a medical "
    "device and does not substitute for a registered dietitian or physician. Users under 18, "
    "individuals who are pregnant or lactating, or anyone managing medical conditions (such as "
    "diabetes, kidney disease, eating disorders, or food-induced anaphylaxis) should consult a "
    "qualified healthcare professional before following any dietary targets."
)
