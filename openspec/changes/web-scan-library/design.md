# Design

## Context

The phone signs in through the native `Auth` module: it opens Cognito's managed login with `identity_provider=Google`, PKCE (S256) and the `openid email profile` scopes, exchanges the code at `/oauth2/token`, and refreshes there with `grant_type=refresh_token` because refresh tokens rotate. The API is an HTTP API whose routes all sit behind a JWT authorizer for the pool's app client; the Lambda reads the user's `sub`. `GET /scans` returns the user's scans with presigned thumbnail links; `GET /scans/{id}` returns the job status. The bucket's CORS rule already allows GET from any origin. The API has no CORS configuration, so browsers block its responses today. See proposal.md.

## Goals / Non-Goals

**Goals:**
- The same account and the same scans as the phone, with no new identity setup.
- No client secret and no long-lived credential in the browser.
- A small, readable client that a later change can host and extend (viewer, upload).

**Non-Goals:**
- Hosting, a custom domain, splat viewing, uploads, offline use.

## Decisions

**Reuse the phone's Cognito app client.** It is already public (no secret) and code-flow only, so a browser can use it with PKCE. A second client would need its own authorizer audience and changes nothing for the user. Trade-off: the web and phone share token lifetimes and the client's settings.

**Hand-written PKCE flow instead of Amplify or an OIDC library.** The flow is the same five steps the Swift module does (verifier, S256 challenge with Web Crypto, redirect, code exchange, refresh) and fits in about 150 lines. Amplify brings a large dependency for the same requests.

**Tokens: access and ID token in memory, the refresh token in `sessionStorage`.** A reload keeps the session; closing the tab ends it. `localStorage` would keep the user signed in across restarts but leaves a 30-day refresh token readable by any script on the origin for longer. Every refresh saves the rotated refresh token. The PKCE verifier and `state` live in `sessionStorage` only for the redirect.

**Sign-out revokes the refresh token, then sends the browser to Cognito's `/logout`** so the managed-login session cookie is cleared too. Google's own session in the browser is not ended, so the next sign-in may go straight through.

**CORS on the HTTP API, origins from a Terraform variable** (`web_origins`, default `["http://localhost:5173"]`), allowing `authorization` and `content-type` headers and the methods the routes use. API Gateway answers the preflight itself, so the authorizer never sees `OPTIONS`.

**`localhost`, not `127.0.0.1`.** Cognito accepts `http` callback addresses only for `localhost`, so the dev server binds to `localhost:5173` and the callback is `http://localhost:5173/auth/callback`.

**Configuration from Terraform outputs.** `web/scripts/write-config.sh` writes `web/.env.local` (gitignored) with the API URL, the Cognito domain and the client id, as the app's script does for `config.local.ts`. All three are public identifiers.

**daisyUI on Tailwind 4**, configured in CSS (`@import "tailwindcss"; @plugin "daisyui";`) with the `@tailwindcss/vite` plugin, dark theme by default to match the app.

## Risks / Trade-offs

- [Cognito's `/oauth2/token` and `/oauth2/revoke` must answer browser requests] -> Amplify's browser sign-in uses the same endpoints; verify with the first real sign-in (task 3.1).
- [Presigned thumbnail links expire after an hour] -> the list is fetched again on load and while jobs run; a stale page shows a placeholder for a broken image.
- [A shared app client means a mistaken client change affects the phone too] -> the Terraform plan for this change must show only `callback_urls`, `logout_urls` and the API's CORS block.
