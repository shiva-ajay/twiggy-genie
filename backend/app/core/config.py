"""App settings, read from environment variables or backend/.env."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    # extra="ignore" lets .env hold values for features that aren't built yet.
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    # SecretStr keeps secrets out of logs and error messages.
    database_url: SecretStr = SecretStr("")
    jwt_secret: SecretStr = SecretStr("")
    access_token_days: int = 7
    mcp_token_days: int = 30
    # Our assumptions for delivery time; the dataset has no speed.
    travel_speed_kmph: float = Field(default=25, gt=0)
    road_factor: float = Field(default=1.3, ge=1)
    confirmation_ttl_minutes: int = Field(default=10, gt=0)
    # 10 = a 30-minute delivery takes 3 real minutes, which suits demos.
    sim_speed: float = Field(default=10, gt=0)
    frontend_origin: str = "http://localhost:5173"


@lru_cache
def get_settings() -> Settings:
    return Settings()
