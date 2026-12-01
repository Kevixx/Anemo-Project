from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(REPO_ROOT_DIR / ".env", BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "AnemoHub API"
    database_url: str = f"sqlite:///{BACKEND_DIR / 'anemohub_dev.db'}"
    storage_backend: Literal["supabase", "local"] = "local"

    supabase_url: str = ""
    supabase_service_key: str = ""
    supabase_publishable_key: str = ""
    supabase_bucket: str = "videos"
    signed_url_expires_in_seconds: int = 3600

    public_api_base_url: str = "http://localhost:8000"
    local_upload_dir: Path = Field(default=BACKEND_DIR / "uploads")

    allowed_origins: str = "http://localhost:5173"
    max_upload_size_mb: int = 500
    split_threshold_mb: int = 50
    storage_timeout_seconds: float = 60.0
    auth_timeout_seconds: float = 15.0

    featherless_base_url: str = "https://api.featherless.ai/v1"
    featherless_api_key: str = ""
    featherless_vision_model: str = "google/gemma-4-26B-A4B-it"
    featherless_chat_model: str = "meta-llama/Llama-3.3-70B-Instruct"
    ml_timeout_seconds: float = 60.0
    ml_max_concurrency: int = 3

    @property
    def max_upload_size_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def split_threshold_bytes(self) -> int:
        return self.split_threshold_mb * 1024 * 1024

    @property
    def cors_origins(self) -> list[str]:
        return [
            origin.strip().rstrip("/")
            for origin in self.allowed_origins.split(",")
            if origin.strip()
        ]

    @property
    def effective_storage_backend(self) -> Literal["supabase", "local"]:
        if self.storage_backend == "supabase":
            return "supabase"
        if self.supabase_url and self.supabase_service_key:
            return "supabase"
        return "local"

    @property
    def supabase_auth_api_key(self) -> str:
        return self.supabase_publishable_key or self.supabase_service_key


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
