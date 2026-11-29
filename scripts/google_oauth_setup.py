"""One-time OAuth consent helper for the loan call-log Google Sheet.

Run after setting GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET:

    $env:APP_ENV='local'; venv\\Scripts\\python.exe scripts/google_oauth_setup.py

The script opens a browser, captures the callback on localhost, exchanges the
authorization code for a refresh token, and saves it to the active env file.
"""
import base64
import hashlib
import os
import secrets
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse

import httpx
from dotenv import set_key

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "apps" / "backend"))

from app.core.env_loader import load_env  # noqa: E402

ENV_PATH = load_env(os.getenv("APP_ENV", "local"))

from app.core.config import settings  # noqa: E402

SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets"
CALLBACK_TIMEOUT_SECONDS = 180


class CallbackHandler(BaseHTTPRequestHandler):
    expected_state = ""
    expected_path = "/"
    result = None

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path != self.expected_path:
            self._respond(404, "Unexpected callback path.")
            return

        params = parse_qs(parsed.query)
        if params.get("state", [""])[0] != self.expected_state:
            self._respond(400, "OAuth state mismatch. Please retry.")
            return

        error = params.get("error", [""])[0]
        code = params.get("code", [""])[0]
        if error or not code:
            CallbackHandler.result = {"error": error or "missing authorization code"}
            self._respond(400, "Google authorization failed. You can close this tab.")
        else:
            CallbackHandler.result = {"code": code}
            self._respond(200, "Authorization complete. You can close this tab.")

        threading.Thread(target=self.server.shutdown, daemon=True).start()

    def _respond(self, status: int, message: str) -> None:
        body = message.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt: str, *args) -> None:
        return


def build_auth_url(
    client_id: str,
    redirect_uri: str,
    state: str,
    challenge: str,
    login_hint: str,
) -> str:
    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": SHEETS_SCOPE,
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "access_type": "offline",
        "prompt": "consent",
    }
    if login_hint:
        params["login_hint"] = login_hint
    return f"{settings.GOOGLE_OAUTH_AUTH_URI}?{urlencode(params)}"


def wait_for_callback(redirect_uri: str, state: str) -> dict:
    parsed = urlparse(redirect_uri)
    host = parsed.hostname or "localhost"
    port = parsed.port or 80

    CallbackHandler.expected_state = state
    CallbackHandler.expected_path = parsed.path or "/"
    CallbackHandler.result = None

    server = ThreadingHTTPServer((host, port), CallbackHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    deadline = time.time() + CALLBACK_TIMEOUT_SECONDS
    try:
        while CallbackHandler.result is None and time.time() < deadline:
            time.sleep(0.2)
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)

    if CallbackHandler.result is None:
        return {"error": "timed out waiting for the browser callback"}
    return CallbackHandler.result


def main() -> int:
    client_id = (settings.GOOGLE_OAUTH_CLIENT_ID or "").strip()
    client_secret = (settings.GOOGLE_OAUTH_CLIENT_SECRET or "").strip()
    if not client_id or not client_secret:
        print(
            "Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in "
            f"{ENV_PATH} first."
        )
        return 1

    redirect_uri = (settings.GOOGLE_OAUTH_REDIRECT_URI or "").strip()
    if not redirect_uri:
        print("GOOGLE_OAUTH_REDIRECT_URI is empty.")
        return 1

    state = secrets.token_urlsafe(24)
    verifier = secrets.token_urlsafe(64)
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("utf-8")).digest())
        .rstrip(b"=")
        .decode("ascii")
    )

    auth_url = build_auth_url(
        client_id,
        redirect_uri,
        state,
        challenge,
        (settings.GOOGLE_OAUTH_LOGIN_HINT or "").strip(),
    )

    print("Opening Google authorization in your browser...")
    print("If it does not open, paste this URL into a browser:")
    print(auth_url)
    print(f"\nWaiting for callback at {redirect_uri}")
    webbrowser.open(auth_url)

    callback = wait_for_callback(redirect_uri, state)
    if callback.get("error"):
        print(f"Google authorization failed: {callback['error']}")
        return 1

    token_uri = (settings.GOOGLE_OAUTH_TOKEN_URI or "https://oauth2.googleapis.com/token").strip()
    with httpx.Client(timeout=20) as client:
        response = client.post(
            token_uri,
            data={
                "grant_type": "authorization_code",
                "code": callback["code"],
                "redirect_uri": redirect_uri,
                "client_id": client_id,
                "client_secret": client_secret,
                "code_verifier": verifier,
            },
        )

    if response.status_code >= 400:
        print(f"Token exchange failed ({response.status_code}): {response.text[:300]}")
        return 1

    refresh_token = response.json().get("refresh_token")
    if not refresh_token:
        print(
            "Google did not return a refresh token. Use a Desktop OAuth client and "
            "make sure prompt=consent is accepted."
        )
        return 1

    set_key(
        str(ENV_PATH),
        "GOOGLE_OAUTH_REFRESH_TOKEN",
        refresh_token,
        quote_mode="always",
    )
    print(f"Google Sheets authorization complete. Refresh token saved to {ENV_PATH.name}.")
    print("Make sure the spreadsheet is shared with your Google account as Editor.")
    print("Verify with: venv\\Scripts\\python.exe scripts/test_google_sheets.py")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
