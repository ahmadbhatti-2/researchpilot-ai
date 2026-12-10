from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[4]


def _is_blank(value: object) -> bool:
    """Empty or whitespace-only text: what an unfilled template line leaves behind."""
    return isinstance(value, str) and not value.strip()


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=PROJECT_ROOT / ".env", extra="ignore")

    @model_validator(mode="before")
    @classmethod
    def _blank_means_default(cls, data: Any) -> Any:
        """`SECRET_KEY=` in a `.env` file should fall back to the default, not become ""."""
        if not isinstance(data, dict):
            return data
        return {key: value for key, value in data.items() if not _is_blank(value)}

    app_env: Literal["development", "test", "production"] = "development"
    log_level: str = "INFO"
    secret_key: SecretStr | None = None
    access_token_minutes: int = 30
    refresh_token_days: int = 30

    database_url: str = Field(
        default="postgresql+asyncpg://researchpilot:researchpilot@localhost:5433/researchpilot"
    )
    redis_url: str = "redis://localhost:6379/0"

    cors_origins: str = "http://localhost:3000"
    sql_echo: bool = False

    # Provider credentials. Missing keys only fail when a provider is actually used.
    llm_provider: str | None = None
    llm_api_key: SecretStr | None = None
    search_provider: str = "tavily"
    search_api_key: SecretStr | None = None

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def jwt_secret(self) -> str:
        """A missing key is only tolerated in development; production refuses to sign tokens."""
        value = self.secret_key.get_secret_value() if self.secret_key else ""
        if value:
            return value
        if self.app_env == "development":
            return "dev-only-secret-change-me-0123456789abcdef"
        raise RuntimeError("SECRET_KEY must be set outside development")


@lru_cache
def get_settings() -> Settings:
    return Settings()
