"""Google Sheets client that mirrors loan call logs into a live spreadsheet.

The spreadsheet is a mirror, not the source of truth: loan records remain in the
Supabase/Postgres database. Sheet sync failures are logged and never block a call
from being saved.

Configure with:
    GOOGLE_OAUTH_CLIENT_ID        OAuth client ID (preferred)
    GOOGLE_OAUTH_CLIENT_SECRET    OAuth client secret
    GOOGLE_OAUTH_REFRESH_TOKEN    one-time consent token from scripts/google_oauth_setup.py
    GOOGLE_SERVICE_ACCOUNT_JSON   fallback: full service-account JSON or an absolute file path
    GOOGLE_SHEET_ID               ID from the spreadsheet URL
    GOOGLE_SHEET_GID              tab gid from the URL (e.g. 0); resolves the tab title automatically
    GOOGLE_SHEET_CALL_LOGS_RANGE  default: Call Logs!A:I
    GOOGLE_SHEET_LOAN_DETAILS_NAME second tab, maintained manually by employees
"""
import json
import logging
import time
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import quote

import httpx
import jwt as pyjwt

from app.core.config import settings

logger = logging.getLogger(__name__)

SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets"
DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token"
SHEETS_BASE_URL = "https://sheets.googleapis.com/v4/spreadsheets"

CALL_LOG_HEADERS = [
    "Call ID",
    "Caller Name",
    "Client Name",
    "Called On",
    "Follow Up",
    "Notes",
    "Status",
    "Created At",
    "Follow-up Date",
]
CALL_LOG_HEADER_CELLS = "A1:I1"


class GoogleSheetsError(RuntimeError):
    """Raised when the Google Sheets API cannot be reached or configured."""


class GoogleSheetsClient:
    """Small async Sheets API client using OAuth user credentials or a service account."""

    def __init__(self) -> None:
        self._credentials: Optional[Dict[str, Any]] = None
        self._credentials_loaded = False
        self._access_token: Optional[str] = None
        self._token_expires_at = 0.0
        self._verified_sheet_ids: set = set()
        self._resolved_sheet_name: Optional[str] = None

    @property
    def sheet_id(self) -> str:
        return (settings.GOOGLE_SHEET_ID or "").strip()

    @property
    def oauth_configured(self) -> bool:
        return bool(
            (settings.GOOGLE_OAUTH_CLIENT_ID or "").strip()
            and (settings.GOOGLE_OAUTH_CLIENT_SECRET or "").strip()
            and (settings.GOOGLE_OAUTH_REFRESH_TOKEN or "").strip()
        )

    @property
    def call_logs_range(self) -> str:
        return (settings.GOOGLE_SHEET_CALL_LOGS_RANGE or "Call Logs!A:I").strip()

    @property
    def sheet_name(self) -> str:
        name = self.call_logs_range.split("!", 1)[0].strip().strip("'")
        return name or "Call Logs"

    @property
    def sheet_gid(self) -> Optional[str]:
        raw = str(settings.GOOGLE_SHEET_GID or "").strip()
        return raw or None

    @property
    def target_sheet_name(self) -> str:
        return self._resolved_sheet_name or self.sheet_name

    @staticmethod
    def _column_letter(index: int) -> str:
        """Convert a 1-based column index to its A1 notation letter(s)."""
        letters = ""
        while index > 0:
            index, remainder = divmod(index - 1, 26)
            letters = chr(65 + remainder) + letters
        return letters

    @staticmethod
    def _a1_sheet_name(name: str) -> str:
        name = name.strip()
        if name.startswith("'") and name.endswith("'"):
            return name
        if any(char in name for char in (" ", "'", "!", "#")):
            return "'" + name.replace("'", "''") + "'"
        return name

    def _tab_range(self, cells: str) -> str:
        return f"{self._a1_sheet_name(self.target_sheet_name)}!{cells}"

    @property
    def target_range(self) -> str:
        configured = self.call_logs_range
        cells = configured.split("!", 1)[1] if "!" in configured else "A:I"
        return self._tab_range(cells) if cells else self._a1_sheet_name(self.target_sheet_name)

    def _load_credentials(self) -> Optional[Dict[str, Any]]:
        if self._credentials_loaded:
            return self._credentials

        self._credentials_loaded = True
        raw = (settings.GOOGLE_SERVICE_ACCOUNT_JSON or "").strip()
        if not raw:
            return None

        try:
            if raw.startswith("{"):
                self._credentials = json.loads(raw)
            else:
                path = Path(raw).expanduser()
                if not path.exists():
                    logger.warning("Google service-account file not found: %s", path)
                    return None
                self._credentials = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            logger.warning("Invalid GOOGLE_SERVICE_ACCOUNT_JSON: %s", exc)
            self._credentials = None
            return None

        if not self._credentials or not self._credentials.get("private_key") or not self._credentials.get("client_email"):
            logger.warning("Google service-account JSON is missing private_key or client_email")
            self._credentials = None
        return self._credentials

    def configured(self) -> bool:
        if not self.sheet_id:
            return False
        if self.oauth_configured:
            return True
        return bool(self._load_credentials())

    def _store_token(self, token_data: Dict[str, Any], now: int) -> str:
        token = token_data.get("access_token")
        if not token:
            raise GoogleSheetsError("Google OAuth returned no access token")

        self._access_token = token
        self._token_expires_at = now + int(token_data.get("expires_in", 3600))

        rotated = token_data.get("refresh_token")
        if rotated and rotated != settings.GOOGLE_OAUTH_REFRESH_TOKEN:
            settings.GOOGLE_OAUTH_REFRESH_TOKEN = rotated
            logger.info("Google OAuth refresh token rotated; save it in the active env file.")
        return token

    async def _oauth_token(self, client: httpx.AsyncClient) -> str:
        response = await client.post(
            (settings.GOOGLE_OAUTH_TOKEN_URI or DEFAULT_TOKEN_URI).strip(),
            data={
                "grant_type": "refresh_token",
                "client_id": settings.GOOGLE_OAUTH_CLIENT_ID,
                "client_secret": settings.GOOGLE_OAUTH_CLIENT_SECRET,
                "refresh_token": settings.GOOGLE_OAUTH_REFRESH_TOKEN,
                "scope": SHEETS_SCOPE,
            },
        )
        if response.status_code >= 400:
            raise GoogleSheetsError(
                f"Google OAuth refresh failed ({response.status_code}): {response.text[:200]}"
            )
        return self._store_token(response.json(), int(time.time()))

    async def _service_account_token(self, client: httpx.AsyncClient) -> str:
        credentials = self._load_credentials()
        if not credentials:
            raise GoogleSheetsError("Google credentials are not configured")

        now = int(time.time())
        payload = {
            "iss": credentials["client_email"],
            "scope": SHEETS_SCOPE,
            "aud": credentials.get("token_uri", DEFAULT_TOKEN_URI),
            "iat": now,
            "exp": now + 3600,
        }
        assertion = pyjwt.encode(payload, credentials["private_key"], algorithm="RS256")
        response = await client.post(
            credentials.get("token_uri", DEFAULT_TOKEN_URI),
            data={
                "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                "assertion": assertion,
            },
        )
        if response.status_code >= 400:
            raise GoogleSheetsError(
                f"Google service-account OAuth failed ({response.status_code}): {response.text[:200]}"
            )
        return self._store_token(response.json(), now)

    async def _bearer_headers(self, client: httpx.AsyncClient) -> Dict[str, str]:
        now = int(time.time())
        if self._access_token and now < self._token_expires_at - 30:
            token = self._access_token
        elif self.oauth_configured:
            token = await self._oauth_token(client)
        else:
            token = await self._service_account_token(client)

        return {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        }

    def _spreadsheet_url(self) -> str:
        return f"{SHEETS_BASE_URL}/{quote(self.sheet_id, safe='')}"

    def _range_url(self, cell_range: str) -> str:
        return f"{self._spreadsheet_url()}/values/{quote(cell_range, safe='!')}"

    async def _ensure_tab(self, client: httpx.AsyncClient, headers: Dict[str, str]) -> None:
        if self.sheet_id in self._verified_sheet_ids:
            return

        response = await client.get(self._spreadsheet_url(), headers=headers)
        if response.status_code == 404:
            raise GoogleSheetsError(
                "Spreadsheet not found. Check GOOGLE_SHEET_ID and share the sheet "
                "with the configured Google account."
            )
        if response.status_code >= 400:
            raise GoogleSheetsError(
                f"Google Sheets metadata failed ({response.status_code}): {response.text[:200]}"
            )

        sheets = response.json().get("sheets", [])
        titles = [sheet.get("properties", {}).get("title") for sheet in sheets]
        gid = self.sheet_gid
        tabs_to_create = []

        if gid is not None:
            matched = next(
                (
                    sheet
                    for sheet in sheets
                    if str(sheet.get("properties", {}).get("sheetId")) == gid
                ),
                None,
            )
            if not matched:
                raise GoogleSheetsError(
                    f"Sheet tab with gid={gid} was not found. Check GOOGLE_SHEET_GID "
                    "and share the correct spreadsheet with the configured Google account."
                )
            self._resolved_sheet_name = (
                matched.get("properties", {}).get("title") or self.sheet_name
            )
        else:
            self._resolved_sheet_name = self.sheet_name
            if self.sheet_name not in titles:
                tabs_to_create.append(self.sheet_name)

        details_name = (settings.GOOGLE_SHEET_LOAN_DETAILS_NAME or "").strip()
        if details_name and details_name not in titles and details_name not in tabs_to_create:
            tabs_to_create.append(details_name)

        if tabs_to_create:
            create = await client.post(
                f"{self._spreadsheet_url()}:batchUpdate",
                headers=headers,
                json={
                    "requests": [
                        {"addSheet": {"properties": {"title": name}}}
                        for name in tabs_to_create
                    ]
                },
            )
            if create.status_code >= 400 and "already exists" not in create.text.lower():
                raise GoogleSheetsError(
                    f"Could not create sheet tab ({create.status_code}): {create.text[:200]}"
                )
            titles.extend(tabs_to_create)

        self._verified_sheet_ids.add(self.sheet_id)

    async def _ensure_header(self, client: httpx.AsyncClient, headers: Dict[str, str]) -> None:
        header_range = self._tab_range(CALL_LOG_HEADER_CELLS)
        response = await client.get(self._range_url(header_range), headers=headers)
        if response.status_code >= 400:
            raise GoogleSheetsError(
                f"Google Sheets read failed ({response.status_code}): {response.text[:200]}"
            )
        values = response.json().get("values", [])
        existing = values[0] if values and values[0] else []
        if len(existing) >= len(CALL_LOG_HEADERS):
            return  # Never overwrite existing header cells.

        # Preserve existing headers and append only missing trailing columns, so an
        # 8-column sheet gains the 9th "Follow-up Date" header without being reset.
        start_index = len(existing) + 1
        header_range = self._tab_range(f"{self._column_letter(start_index)}1")
        put = await client.put(
            f"{self._range_url(header_range)}?valueInputOption=RAW",
            headers=headers,
            json={
                "range": header_range,
                "values": [CALL_LOG_HEADERS[len(existing):]],
            },
        )
        if put.status_code >= 400:
            raise GoogleSheetsError(
                f"Google Sheets header update failed ({put.status_code}): {put.text[:200]}"
            )

    @staticmethod
    def _call_log_row(call_log: Dict[str, Any]) -> List[Any]:
        return [
            call_log.get("call_log_id") or call_log.get("id") or "",
            call_log.get("employee_name") or "",
            call_log.get("client_name") or "",
            call_log.get("call_at") or "",
            call_log.get("follow_up_date") or "",
            call_log.get("notes") or "",
            call_log.get("call_status") or "",
            call_log.get("created_at") or "",
            call_log.get("follow_up_due_date") or call_log.get("follow_up_date") or "",
        ]

    async def append_call_log(self, call_log: Dict[str, Any]) -> bool:
        """Append one call log row. Returns False when Sheets is not configured."""
        if not self.configured():
            return False

        timeout = max(1.0, float(settings.GOOGLE_SHEET_TIMEOUT_SECONDS or 10.0))
        async with httpx.AsyncClient(timeout=timeout) as client:
            headers = await self._bearer_headers(client)
            await self._ensure_tab(client, headers)
            await self._ensure_header(client, headers)

            append_url = (
                f"{self._range_url(self.target_range)}:append"
                "?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS"
            )
            response = await client.post(
                append_url,
                headers=headers,
                json={"values": [self._call_log_row(call_log)]},
            )
            if response.status_code >= 400:
                raise GoogleSheetsError(
                    f"Google Sheets append failed ({response.status_code}): {response.text[:200]}"
                )
        return True


google_sheets = GoogleSheetsClient()
