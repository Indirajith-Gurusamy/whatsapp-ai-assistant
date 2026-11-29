"""Verify the active DATABASE_URL and loan tables.

Usage:
    $env:APP_ENV='local'; venv\\Scripts\\python.exe scripts/check_supabase.py
"""
import asyncio
import os
import sys
from pathlib import Path
from urllib.parse import urlparse

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "apps" / "backend"))

from app.core.env_loader import load_env  # noqa: E402
from app.core.config import settings  # noqa: E402

load_env(os.getenv("APP_ENV", "local"))

LOAN_TABLES = [
    "loan_employees",
    "loan_clients",
    "loan_tasks",
    "loan_call_logs",
    "loan_follow_ups",
]


async def check() -> int:
    parsed = urlparse(settings.DATABASE_URL)
    print(f"Database host: {parsed.hostname}:{parsed.port or 5432}")
    print(f"Database name: {parsed.path.lstrip('/') or '(default)'}")

    try:
        import asyncpg
    except ImportError as exc:
        print(f"asyncpg is required: {exc}")
        return 1

    try:
        connection = await asyncpg.connect(settings.DATABASE_URL, timeout=10)
    except Exception as exc:
        print(f"Database connection failed: {exc}")
        return 1

    try:
        current_db = await connection.fetchval("SELECT current_database()")
        current_user = await connection.fetchval("SELECT current_user")
        print(f"Connected as {current_user} to {current_db}")

        existing = await connection.fetch(
            """
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = ANY($1::text[])
            """,
            LOAN_TABLES,
        )
        names = {row["table_name"] for row in existing}
        for table in LOAN_TABLES:
            print(f"  {table}: {'OK' if table in names else 'MISSING'}")
        if len(names) != len(LOAN_TABLES):
            print(
                "Loan tables are missing. Run: "
                "venv\\Scripts\\python.exe scripts/db.py push local"
            )
            return 1
    finally:
        await connection.close()

    return 0


def main() -> int:
    return asyncio.run(check())


if __name__ == "__main__":
    raise SystemExit(main())
