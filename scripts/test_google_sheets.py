"""Append a test row to the configured Google Sheet.

Usage:
    $env:APP_ENV='local'; venv\\Scripts\\python.exe scripts/test_google_sheets.py
"""
import asyncio
import os
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "apps" / "backend"))

from app.core.env_loader import load_env  # noqa: E402

load_env(os.getenv("APP_ENV", "local"))

from app.core.google_sheets import google_sheets  # noqa: E402


async def append_test_row() -> None:
    await google_sheets.append_call_log(
        {
            "call_log_id": "SHEET-TEST",
            "call_at": "2026-01-01T00:00:00Z",
            "employee_id": "TESTEMP1",
            "employee_name": "Connectivity Test",
            "client_id": "TESTCLI1",
            "client_name": "Connectivity Test Client",
            "task_id": "",
            "call_status": "CONNECTED",
            "client_response": "INTERESTED",
            "follow_up_required": False,
            "follow_up_date": None,
            "notes": "Google Sheets connectivity test",
            "created_at": "2026-01-01T00:00:00Z",
        }
    )


def main() -> int:
    if not google_sheets.configured():
        print(
            "Google Sheets is not configured. Set OAuth client credentials and "
            "GOOGLE_SHEET_ID in the active apps/env/{APP_ENV}.env file, then run "
            "scripts/google_oauth_setup.py."
        )
        return 1

    asyncio.run(append_test_row())
    print(f"Google Sheet row appended to spreadsheet {google_sheets.sheet_id}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
