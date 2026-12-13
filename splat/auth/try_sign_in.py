#!/usr/bin/env python3
"""Try the sign-in flow from a terminal, before the app has any sign-in code.

Opens the Cognito sign-in page in your browser, catches the redirect on localhost, exchanges the code with
PKCE, and checks what the app will rely on: who you signed in as, the access token's claims, that refresh
rotates the refresh token, and that sign-out (revoke) really ends the session. Tokens are never printed.

    python3 splat/auth/try_sign_in.py            # sign in, check, then revoke
    python3 splat/auth/try_sign_in.py --no-browser   # print the sign-in URL instead of opening it

Needs http://localhost:53682/callback in the app client's callback URLs (set in the dev tfvars).
"""

import argparse
import base64
import hashlib
import json
import re
import secrets
import sys
import threading
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

PORT = 53682
REDIRECT = f"http://localhost:{PORT}/callback"
CONFIG = Path(__file__).resolve().parents[2] / "SplatStudio" / "src" / "config.local.ts"


def read_config(path: Path = CONFIG) -> tuple[str, str, str]:
    text = path.read_text()
    domain = re.search(r'domain:\s*"([^"]+)"', text)
    client = re.search(r'clientId:\s*"([^"]+)"', text)
    api = re.search(r'url:\s*"([^"]+)"', text)
    if not domain or not client or not api:
        sys.exit(f"No valid sign-in configuration in {path}.")
    return domain.group(1), client.group(1), api.group(1)


def call_api(api: str, path: str, token: str | None, want_body: bool = False):
    request = urllib.request.Request(api + path)
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return (response.status, json.loads(response.read())) if want_body else response.status
    except urllib.error.HTTPError as error:
        return (error.code, {}) if want_body else error.code


def pkce_pair() -> tuple[str, str]:
    verifier = base64.urlsafe_b64encode(secrets.token_bytes(48)).rstrip(b"=").decode()
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


def claims(token: str) -> dict:
    payload = token.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))


def post(url: str, fields: dict) -> tuple[int, dict]:
    request = urllib.request.Request(url, data=urllib.parse.urlencode(fields).encode(), method="POST")
    request.add_header("Content-Type", "application/x-www-form-urlencoded")
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            body = response.read()
            return response.status, json.loads(body) if body else {}
    except urllib.error.HTTPError as error:
        body = error.read()
        try:
            return error.code, json.loads(body)
        except ValueError:
            return error.code, {"error": body.decode(errors="replace")[:200]}


def wait_for_callback(state: str, seconds: int = 300) -> dict:
    result: dict = {}
    done = threading.Event()

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            if urllib.parse.urlparse(self.path).path != "/callback":
                self.send_response(404)
                self.end_headers()
                return
            result.update({key: values[0] for key, values in query.items()})
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            self.wfile.write(b"You can close this tab and go back to the terminal.")
            done.set()

        def log_message(self, *_):
            pass

    server = HTTPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    done.wait(seconds)
    server.shutdown()
    if not result:
        sys.exit("Timed out waiting for the sign-in to finish.")
    if result.get("state") != state:
        sys.exit("The state in the callback did not match the request. Discarded.")
    return result


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--keep", action="store_true", help="do not revoke the session at the end")
    parser.add_argument("--config", type=Path, default=CONFIG, help="read an alternate public app configuration")
    args = parser.parse_args()

    domain, client_id, api = read_config(args.config)
    verifier, challenge = pkce_pair()
    state = secrets.token_urlsafe(16)
    url = f"{domain}/oauth2/authorize?" + urllib.parse.urlencode(
        {
            "client_id": client_id,
            "response_type": "code",
            "scope": "openid email profile",
            "redirect_uri": REDIRECT,
            "identity_provider": "Google",
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "state": state,
        }
    )
    if args.no_browser:
        print(url)
    else:
        print("Opening the sign-in page in your browser...")
        webbrowser.open(url)

    callback = wait_for_callback(state)
    if "error" in callback:
        print("Sign-in refused:", callback.get("error_description") or callback["error"])
        sys.exit(1)

    status, tokens = post(
        f"{domain}/oauth2/token",
        {
            "grant_type": "authorization_code",
            "client_id": client_id,
            "code": callback["code"],
            "redirect_uri": REDIRECT,
            "code_verifier": verifier,
        },
    )
    if status != 200:
        sys.exit(f"Code exchange failed ({status}): {tokens.get('error')}")

    identity, access = claims(tokens["id_token"]), claims(tokens["access_token"])
    print("Signed in as:", identity.get("email"), "| email_verified:", identity.get("email_verified"))
    print("User id (sub):", identity.get("sub"))
    print("Access token: token_use =", access.get("token_use"), "| client_id matches:", access.get("client_id") == client_id)
    print("Access token lifetime (s):", access["exp"] - access["iat"])
    print("Refresh token returned:", "refresh_token" in tokens)

    print("API without a token is refused:", call_api(api, "/scans", None) == 401)
    status, listing = call_api(api, "/scans", tokens["access_token"], want_body=True)
    print("API with your access token lists scans:", status == 200, f"({len(listing.get('scans', []))} in your library)")
    print("API hides a scan that does not exist:", call_api(api, "/scans/not-a-real-scan", tokens["access_token"]) == 404)

    refresh = tokens["refresh_token"]
    status, renewed = post(
        f"{domain}/oauth2/token",
        {"grant_type": "refresh_token", "client_id": client_id, "refresh_token": refresh},
    )
    print("Refresh works:", status == 200)
    rotated = status == 200 and renewed.get("refresh_token") not in (None, refresh)
    print("Refresh token rotated:", rotated)
    current = renewed.get("refresh_token", refresh) if status == 200 else refresh

    if args.keep:
        print("Left the session open (--keep).")
        return
    status, _ = post(f"{domain}/oauth2/revoke", {"token": current, "client_id": client_id})
    print("Revoke accepted:", status == 200)
    status, _ = post(
        f"{domain}/oauth2/token",
        {"grant_type": "refresh_token", "client_id": client_id, "refresh_token": current},
    )
    print("Refresh after revoke is refused:", status != 200)


if __name__ == "__main__":
    main()
