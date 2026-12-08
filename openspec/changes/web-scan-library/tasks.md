# Tasks

IN PROGRESS (2026-12-08). Local only; hosting is a later change.

## 1. Infrastructure

- [x] 1.1 DONE 2026-12-08: plan was 0 to add, 2 to change, 0 to destroy (the API's `cors_configuration`, the client's `callback_urls` and `logout_urls`). `web_origins` variable and `cors_configuration` on the HTTP API; add `http://localhost:5173/auth/callback` to the callback list and `http://localhost:5173/` to the sign-out list for development. Verify with `terraform validate`, then a plan that changes only the API's CORS block and the client's two lists.
- [x] 1.2 DONE 2026-12-07: preflight `OPTIONS /scans/<id>/details` from localhost:5173 returned 204 with `access-control-allow-origin`. APPLIED 2026-12-08; `describe-user-pool-client` lists both localhost addresses beside the existing ones. Preflight not yet checked. Apply the plan (owner's OK). Verify a preflight `OPTIONS /scans` from `http://localhost:5173` returns `access-control-allow-origin`.

## 2. Web client

- [x] 2.1 DONE: `tsc`, 13 vitest tests and `npm run build` pass (run by the owner; the Xcode-hosted sandbox cannot run Node tools). Replace `web/` with Vite, React, TypeScript, Tailwind 4 and daisyUI; `scripts/write-config.sh` writes `.env.local`. Verify with `npm run build`.
- [x] 2.2 DONE (unit tests). PKCE sign-in, code exchange, refresh with rotation, sign-out with revoke. Verify with unit tests on the request building, state check and token handling.
- [x] 2.3 DONE (formatting tests, build). Scan library: thumbnail, name, date, length, state with the job's message, frames placed, room size; refresh while a scan is queued or processing; signed-out and error states. Verify with unit tests on formatting and a build.

## 3. Check it for real

- [x] 3.1 DONE 2026-12-07: the owner signed in on localhost:5173 and used the library and scan pages throughout the session. Sign in with Google on `http://localhost:5173`, see the same scans as the phone, reload (still signed in), sign out (back to the sign-in screen; Google may still pick the account itself, since its own session is not ended).
