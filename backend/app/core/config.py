"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_ROOT.parent


class Settings(BaseSettings):
    """Typed settings for WaterCare AI FastAPI backend."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "WaterCare AI API"
    environment: str = "development"
    debug: bool = True

    # Database
    database_url: str = f"sqlite:///{(BACKEND_ROOT / 'watercare_local.db').as_posix()}"

    # Authentication
    auth_provider: str = "local"  # "local" or "supabase"
    jwt_secret_key: str = "watercare-dev-secret-change-in-production-32chars"
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 1440

    # Supabase
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_jwt_secret: str = ""
    supabase_service_role_key: str = ""
    supabase_storage_bucket: str = "watercare-reports"

    # CORS & Frontend URL
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    public_app_url: str = "http://localhost:5173"

    # ML Model Integration (optional; unavailable until trained in Colab)
    ml_model_path: str = ""
    ml_model_name: str = "WaterCare Random Forest Classifier"
    ml_model_version: str = "pending"

    # Storage & Security
    reports_dir: str = str(BACKEND_ROOT / "generated_reports")
    verify_rate_limit_per_minute: int = 30
    seed_demo_on_empty: bool = False

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def resolved_reports_dir(self) -> Path:
        path = Path(self.reports_dir)
        if not path.is_absolute():
            path = BACKEND_ROOT / path
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def resolved_treatment_docs_dir(self) -> Path:
        path = self.resolved_reports_dir / "treatment_docs"
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def is_supabase_auth(self) -> bool:
        return self.auth_provider.lower() == "supabase" and bool(self.supabase_url)


@lru_cache
def get_settings() -> Settings:
    return Settings()
