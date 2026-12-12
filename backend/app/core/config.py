from pathlib import Path
from typing import Literal
from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_INSECURE_JWT_SECRET = "dev-only-insecure-secret-change-me-at-least-32-bytes"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).resolve().parents[3] / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ENVIRONMENT: Literal["development", "test", "production"] = "development"
    DEPLOYMENT_PROFILE: Literal["local", "free_demo", "standard"] = "local"
    ENABLE_SCHEDULED_REMINDERS: bool = True
    DATABASE_URL: str = "postgresql+psycopg://subtrack:subtrack_dev_password@localhost:5432/subtrack"
    REDIS_URL: str = ""
    CELERY_BROKER_URL: str = "redis://localhost:6379/0"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/0"
    JWT_SECRET_KEY: str = DEV_INSECURE_JWT_SECRET
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    INVITATION_EXPIRE_HOURS: int = 72
    PASSWORD_RESET_EXPIRE_MINUTES: int = 30
    CORS_ORIGINS: str = "http://localhost:5173"
    AUTH_RATE_LIMIT_MAX_REQUESTS: int = 20
    AUTH_RATE_LIMIT_WINDOW_SECONDS: int = 60

    SEED_ADMIN_EMAIL: str = "sacha@subtrack.dev"
    SEED_ADMIN_PASSWORD: str = "ChangeMe123!"
    SEED_MEMBER_EMAIL: str = "neha@subtrack.dev"
    SEED_MEMBER_PASSWORD: str = "ChangeMe123!"

    BOOTSTRAP_ADMIN_EMAIL: str = ""
    BOOTSTRAP_ADMIN_PASSWORD: str = ""
    BOOTSTRAP_ADMIN_NAME: str = "Admin"
    BOOTSTRAP_GROUP_NAME: str = "Weekend Crew"

    @field_validator("DATABASE_URL")
    @classmethod
    def normalize_postgres_driver(cls, v: str) -> str:
        if v.startswith("postgres://"):
            return "postgresql+psycopg://" + v[len("postgres://") :]
        if v.startswith("postgresql://"):
            return "postgresql+psycopg://" + v[len("postgresql://") :]
        return v

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def redis_rate_limit_url(self) -> str:
        return self.REDIS_URL or self.CELERY_BROKER_URL

    @property
    def scheduled_reminders_enabled(self) -> bool:
        if self.DEPLOYMENT_PROFILE == "free_demo":
            return False
        return self.ENABLE_SCHEDULED_REMINDERS

    @model_validator(mode="after")
    def validate_production_safety(self) -> "Settings":
        if self.ENVIRONMENT == "production":
            if self.JWT_SECRET_KEY == DEV_INSECURE_JWT_SECRET or len(self.JWT_SECRET_KEY) < 32:
                raise ValueError(
                    "Unsafe JWT_SECRET_KEY in production: must be a strong random secret (>= 32 chars)."
                )
            if "*" in self.cors_origins_list:
                raise ValueError("Unsafe CORS_ORIGINS in production: wildcard '*' is forbidden.")
            if "subtrack_dev_password" in self.DATABASE_URL:
                raise ValueError("Unsafe DATABASE_URL in production: default dev password is forbidden.")
        return self


settings = Settings()
