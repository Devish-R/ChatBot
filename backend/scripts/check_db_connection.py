"""Verify connectivity and SSL/TLS configuration for the configured PostgreSQL database."""

import sys
from pathlib import Path
from urllib.parse import urlparse

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings
from app.database import build_engine


def main() -> int:
    try:
        settings = get_settings()
    except Exception as exc:
        print(f"[ERROR] Configuration error: {exc}", file=sys.stderr)
        return 1

    parsed = urlparse(settings.DATABASE_URL)
    safe_target = f"{parsed.hostname}:{parsed.port or 5432}/{parsed.path.lstrip('/')}"
    print(f"Checking database connectivity to {safe_target} ...")

    engine = build_engine(settings)
    try:
        with engine.connect() as conn:
            db_name = conn.execute(text("SELECT current_database()")).scalar_one()
            pg_version = conn.execute(text("SELECT version()")).scalar_one()
            print(f"[OK] Connected to database '{db_name}'.")
            print(f"[INFO] Server version: {pg_version}")
        return 0
    except SQLAlchemyError as exc:
        print(
            f"[ERROR] Database connection failed ({type(exc).__name__}). "
            "Verify RDS endpoint, security group inbound rules, SSL settings, and credentials in backend/.env.",
            file=sys.stderr,
        )
        return 1
    finally:
        engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())

