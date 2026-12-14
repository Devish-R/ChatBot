from functools import lru_cache
from pathlib import Path
from typing import Optional

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]
ENV_FILE_PATH = BACKEND_DIR / ".env"


class Settings(BaseSettings):
    """Centralized application configuration loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE_PATH),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )

    APP_NAME: str = "AI Document Chatbot"
    APP_ENV: str = "development"

    DATABASE_URL: str = Field(
        default="",
        description="SQLAlchemy PostgreSQL connection URL for AWS RDS.",
    )
    DB_SSL_ROOT_CERT: Optional[str] = Field(
        default=None,
        description="Optional path to AWS RDS CA bundle for sslmode=verify-full.",
    )

    JWT_SECRET_KEY: str = Field(
        default="",
        description="Cryptographic secret key used to sign and verify JWTs.",
    )
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 30

    FRONTEND_ORIGIN: str = "http://localhost:5173"

    # AWS & S3 Configuration (uses IAM role automatically if keys are omitted in AWS)
    AWS_ACCESS_KEY_ID: Optional[str] = None
    AWS_SECRET_ACCESS_KEY: Optional[str] = None
    AWS_SESSION_TOKEN: Optional[str] = None
    AWS_REGION: str = "ap-south-1"
    S3_BUCKET_NAME: str = "chatbot-bucket-537595753861-ap-south-1-an"

    # Amazon Bedrock Model / Inference Profile IDs for ap-south-1
    BEDROCK_EMBEDDING_MODEL_ID: str = "amazon.titan-embed-text-v2:0"
    BEDROCK_EMBEDDING_DIMENSIONS: int = 1024
    BEDROCK_NOVA_MICRO_MODEL_ID: str = "apac.amazon.nova-micro-v1:0"
    BEDROCK_NOVA_LITE_MODEL_ID: str = "apac.amazon.nova-lite-v1:0"
    BEDROCK_NOVA_PRO_MODEL_ID: str = "apac.amazon.nova-pro-v1:0"

    # PDF & RAG Configuration
    MAX_PDF_SIZE_BYTES: int = 25 * 1024 * 1024  # 25 MB per PDF
    RAG_TOP_K: int = 6
    RAG_RELEVANCE_THRESHOLD: float = 0.28

    @field_validator("JWT_SECRET_KEY")
    @classmethod
    def validate_jwt_secret_key(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned or len(cleaned) < 32:
            raise ValueError(
                "JWT_SECRET_KEY is missing or invalid (must be at least 32 characters). "
                "Run `python scripts/setup_env.py` in backend/ to generate one automatically."
            )
        return cleaned

    @field_validator("JWT_EXPIRE_MINUTES")
    @classmethod
    def validate_jwt_expire_minutes(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("JWT_EXPIRE_MINUTES must be a positive integer.")
        return value

    @field_validator("DATABASE_URL")
    @classmethod
    def validate_database_url(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError(
                "DATABASE_URL is not configured. Set DATABASE_URL in backend/.env "
                "pointing to your AWS RDS PostgreSQL database."
            )
        return cleaned

    @field_validator("BEDROCK_EMBEDDING_DIMENSIONS")
    @classmethod
    def validate_embedding_dims(cls, value: int) -> int:
        if value not in (256, 512, 1024):
            raise ValueError("BEDROCK_EMBEDDING_DIMENSIONS for Titan v2 must be 256, 512, or 1024.")
        return value


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
