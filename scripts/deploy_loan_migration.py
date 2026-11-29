"""Sync the Prisma schema to the database in the active APP_ENV profile.

Usage:
    $env:APP_ENV='local'; venv\\Scripts\\python.exe scripts/deploy_loan_migration.py
"""
import os
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "apps" / "backend"))

from app.core.env_loader import load_env  # noqa: E402

profile = os.getenv("APP_ENV", "local")
env_path = load_env(profile)
print(f"Syncing Prisma schema using {env_path.name}")

command = [
    sys.executable,
    str(REPO_ROOT / "scripts" / "db.py"),
    "push",
    profile,
]
result = subprocess.run(command, cwd=REPO_ROOT, check=False)
if result.returncode != 0:
    raise SystemExit(result.returncode)
print("Prisma schema is up to date")
