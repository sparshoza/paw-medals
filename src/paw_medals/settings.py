"""Configuration, read from environment variables (and a local .env file)."""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", env_ignore_empty=True)

    database_url: str
    jwt_secret: str
    storage_backend: Literal["memory", "r2"]
    r2_bucket: str
    r2_endpoint: str | None = None
    sandbox_ttl_hours: int = 24
    client_hash_salt: str
    client_ip_header: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
