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
    redis_url: SecretStr = SecretStr("")  # empty = no cache, and count in memory
    access_token_days: int = 7
    mcp_token_days: int = 30
    signup_open: bool = True  # false = nobody can create an account
    # Our assumptions for delivery time; the dataset has no speed.
    travel_speed_kmph: float = Field(default=25, gt=0)
    road_factor: float = Field(default=1.3, ge=1)
    confirmation_ttl_minutes: int = Field(default=10, gt=0)
    # 10 = a 30-minute delivery takes 3 real minutes, which suits demos.
    sim_speed: float = Field(default=10, gt=0)
    # Rate limits. Guests, login and test tokens count per IP address, chat and MCP per user.
    chat_per_minute: int = Field(default=10, gt=0)
    chat_per_day: int = Field(default=100, gt=0)
    # Anyone can get a new test user, so these two protect the AI credit.
    chat_per_day_per_ip: int = Field(default=300, gt=0)
    chat_per_day_test_users: int = Field(default=500, gt=0)  # all of them together
    guest_per_minute: int = Field(default=120, gt=0)
    login_per_minute: int = Field(default=10, gt=0)
    mcp_per_minute: int = Field(default=120, gt=0)
    eval_tokens_per_minute: int = Field(default=60, gt=0)
    render: bool = False  # Render sets RENDER=true on its servers by itself
    frontend_origin: str = "http://localhost:5173"

    # The AI models. If the first one fails, the fallback is used.
    openrouter_api_key: SecretStr = SecretStr("")
    llm_gateway_api_key: SecretStr = SecretStr("")
    llm_gateway_url: str = "https://api.llmgateway.io/v1"
    llm_model: str = "openrouter/openai/gpt-6-luna"
    llm_fallback_model: str = "llmgateway/claude-haiku-5-5"
    # 0 = steady, predictable answers. Higher = more varied.
    llm_temperature: float = Field(default=0.2, ge=0, le=2)
    llm_max_tokens: int = Field(default=2000, gt=0)  # longest reply
    llm_timeout_seconds: float = Field(default=30, gt=0)

    # Langfuse records what Genie does. Without keys, nothing is recorded.
    langfuse_public_key: str = ""
    langfuse_secret_key: SecretStr = SecretStr("")
    langfuse_base_url: str = "https://cloud.langfuse.com"


@lru_cache
def get_settings() -> Settings:
    return Settings()
