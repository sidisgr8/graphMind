"""Application settings powered by Pydantic v2."""

from functools import lru_cache
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Application
    app_env: Literal["development", "staging", "production", "test"] = "development"
    app_name: str = "GraphMind"
    app_debug: bool = True
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    frontend_url: str = "http://localhost:5173"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Security
    jwt_secret_key: str = "dev-only-change-in-production-graphmind-secret-key-min-32-chars"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 14
    csrf_secret_key: str = "dev-only-change-in-production-graphmind-csrf-key-min-32-chars"
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    access_cookie_name: str = "gm_access"
    refresh_cookie_name: str = "gm_refresh"
    csrf_cookie_name: str = "gm_csrf"
    enforce_csrf: bool = True

    # Database
    database_url: str = "sqlite:///./data/graphmind.db"
    sqlite_journal_mode: Literal["WAL", "DELETE", "TRUNCATE", "PERSIST", "MEMORY"] = "WAL"

    # Optional Redis / Celery
    redis_url: str = ""

    # Storage
    storage_backend: Literal["local", "azure_blob"] = "local"
    local_storage_path: str = "./data/storage"
    azure_storage_connection_string: str = ""
    azure_storage_container_raw: str = "papers-raw"
    max_upload_size_mb: int = 50

    # OAuth (optional)
    google_client_id: str = ""
    google_client_secret: str = ""
    microsoft_client_id: str = ""
    microsoft_client_secret: str = ""
    oauth_redirect_base_url: str = "http://localhost:8000/api/v1/auth/oauth"

    # Email ("console" | "smtp" | "resend" | "acs")
    email_backend: Literal["console", "smtp", "resend", "acs"] = "console"
    email_from: str = "noreply@graphmind.local"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_use_tls: bool = True
    resend_api_key: str = ""

    # Observability
    log_level: str = "INFO"
    log_format: Literal["console", "json"] = "console"

    # Rate limits (requests per 60s window)
    rate_limit_auth_per_min: int = 20
    rate_limit_discovery_per_min: int = 30
    rate_limit_default_per_min: int = 120

    # Scholarly Discovery APIs
    openalex_api_url: str = "https://api.openalex.org"
    openalex_mailto: str = ""
    semantic_scholar_api_url: str = "https://api.semanticscholar.org/graph/v1"
    semantic_scholar_api_key: str = ""
    arxiv_api_url: str = "https://export.arxiv.org/api/query"
    discovery_timeout_seconds: float = 18.0
    discovery_cache_ttl_seconds: int = 21600

    # Provider-independent LLM settings ("none" | "azure_openai" | "openai_compatible")
    llm_provider: Literal["none", "azure_openai", "openai_compatible"] = "none"
    llm_model: str = ""
    llm_api_key: str = ""
    llm_base_url: str = ""
    llm_timeout_seconds: float = 45.0
    azure_openai_endpoint: str = ""
    azure_openai_api_key: str = ""
    azure_openai_api_version: str = "2024-10-21"
    azure_openai_deployment: str = ""

    # Provider-independent Embedding settings ("local" | "openai_compatible" | "azure_openai")
    embedding_provider: Literal["local", "openai_compatible", "azure_openai"] = "local"
    embedding_model: str = ""
    embedding_api_key: str = ""
    embedding_base_url: str = ""
    azure_openai_embedding_deployment: str = ""

    @field_validator("database_url")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        url = value.strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg://" + url.removeprefix("postgres://")
        if url.startswith("postgresql://"):
            return "postgresql+psycopg://" + url.removeprefix("postgresql://")
        return url

    @field_validator("cors_origins")
    @classmethod
    def normalize_cors(cls, value: str) -> str:
        return value.strip()

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()
