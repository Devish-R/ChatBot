"""Verify that the PostgreSQL schema matches Phase 1 + Phase 2 expectations."""

import sys
from pathlib import Path

from sqlalchemy import inspect, text
from sqlalchemy.exc import SQLAlchemyError

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings
from app.database import build_engine

EXPECTED_TABLES = {
    "users": {"id", "full_name", "email", "password_hash", "created_at"},
    "documents": {"id", "user_id", "filename", "s3_key", "status", "error_message", "file_size", "page_count", "created_at", "updated_at"},
    "document_chunks": {"id", "document_id", "user_id", "chunk_index", "page_number", "content", "embedding", "created_at"},
    "conversations": {"id", "user_id", "selected_model", "title", "created_at", "updated_at"},
    "messages": {"id", "conversation_id", "user_id", "role", "content", "sources", "created_at"},
}


def main() -> int:
    try:
        settings = get_settings()
    except Exception as exc:
        print(f"[ERROR] Configuration error: {exc}", file=sys.stderr)
        return 1

    engine = build_engine(settings)
    try:
        with engine.connect() as conn:
            ext_installed = conn.execute(
                text("SELECT extversion FROM pg_extension WHERE extname = 'vector'")
            ).scalar_one_or_none()
            if not ext_installed:
                print("[ERROR] PostgreSQL extension 'vector' (pgvector) is not installed.", file=sys.stderr)
                return 1

        inspector = inspect(engine)
        tables = set(inspector.get_table_names())

        for table_name, expected_cols in EXPECTED_TABLES.items():
            if table_name not in tables:
                print(f"[ERROR] Table '{table_name}' does not exist. Run Alembic migration first.", file=sys.stderr)
                return 1
            columns = {col["name"] for col in inspector.get_columns(table_name)}
            missing_cols = expected_cols - columns
            if missing_cols:
                print(f"[ERROR] Missing columns on '{table_name}': {sorted(missing_cols)}", file=sys.stderr)
                return 1

        print("[OK] Schema verification passed:")
        print(f"     - pgvector extension installed: v{ext_installed}")
        print(f"     - Verified tables: {sorted(EXPECTED_TABLES.keys())}")
        return 0
    except SQLAlchemyError as exc:
        print(f"[ERROR] Schema verification failed ({type(exc).__name__}).", file=sys.stderr)
        return 1
    finally:
        engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
