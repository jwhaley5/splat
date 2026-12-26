# Tasks

## 1. Root route

- [x] 1.1 DONE 2026-12-25: replace the `useEffect` in `__root.tsx` with a `beforeLoad` that skips `/auth/callback` and does not await `session.accessToken()` when `session.state().status` is `signedIn`.
- [x] 1.2 DONE: a failed renewal leaves the session signed out inside `AuthSession` (no unhandled rejection from the unawaited call): `refresh()` catches every failure and calls `forget()`, so `accessToken()` never rejects. Checked by reading it and by the dead-session tests.

## 2. Signed-in layout route

- [x] 2.1 DONE: `routes/_authed.tsx` awaits `session.accessToken()` when the state is signed in; it does not redirect, `Authenticated` still shows the sign-in screen.
- [x] 2.2 DONE: moved `index.tsx` to `_authed.index.tsx` and `scans.$id.tsx` to `_authed.scans.$id.tsx`; the addresses are unchanged and `routeTree.gen.ts` is regenerated (`vite build` does it; `npm run build` runs `tsc` first, so it fails on the new ids until the tree has been regenerated once).
- [x] 2.3 DONE: `NotFound` in `__root.tsx` shows a spinner until the renewal settles, then the library behind `Authenticated`. It sits outside `_authed`, so it cannot use that route's `beforeLoad`; a small `useRenewed` hook does the same wait.

## 3. Verification

- [x] 3.1 DONE: `routes.session.test.ts` (7 tests, a real `AuthSession` and router; the wait test was checked to fail when `_authed` stops awaiting) for: no token request without a stored session; one request across several navigations; none on `/auth/callback`; a public route resolving while the request is pending; a dead session leaving a public route in place and a signed-in route on the sign-in screen.
- [x] 3.2 DONE: `npx tsc --noEmit`, `npm test`, `npm run build`, `sh .claude/skills/web-ui/scripts/check-ui.sh`, `openspec validate session-renewal-on-routes` pass. `check-ui` reports two `min-w-[NNNpx]` hits in `HillClimbFigures.tsx`, which this change does not touch.
- [x] 3.3 DONE 2026-12-25, in Playwright's browser against `npm run dev` with the owner's real Google sign-in (the owner signed in by hand; the token endpoint was delayed or aborted with `page.route`; the real refresh token was stashed and restored around the dead-session tests):
  - Slow token endpoint (3 s), `/writing/umeyama`: the post was visible at 246 ms, the email reached the header at 3405 ms, one `refresh_token` request.
  - Same delay, `/`: first content at 3415 ms, and the sign-in screen never appeared (a MutationObserver watched for it). One request.
  - Reload of `/writing`, then a click to the library: one request in total, none for the click. A reload on a real scan page kept its address and showed no sign-in screen.
  - `/nowhere`: the "Checking your session" spinner showed, the address stayed, then the library; no sign-in screen at any point.
  - Dead session (`splat.refreshToken` set to a bad value, Cognito answered 400): on `/writing/umeyama` the post stayed, the header showed no email, and the token was cleared; on `/` the sign-in screen showed at `/` and the token was cleared. One request each.
  - `/auth/callback` with a stored session: the only token request started from `/`, after the callback failed and returned there, none from the callback address.
  - Console errors: none on `/`, `/writing/umeyama`, `/design` or a scan page. One on `/writing`, which is not from this change: `HillClimbFigures.tsx` lines 72 and 357 build a path that begins `M36.0 V324.0`, and `M` needs an x and a y, so the browser drops the whole "best so far" step line in the two hill-climb figures. The lines are identical at `cd8a8c6`, before this branch. Not fixed here.
- [ ] 3.4 Not checked: a refresh token that expires or is revoked while the page stays open (route guards only run on navigation; the API client's 401 handling is separate, see Out of scope in the proposal).

## 4. Found while checking, not part of this change

- A refresh that fails because the network failed signs the user out, the same as a refused token. Checked 2026-12-25: with the token request aborted, a reload showed the sign-in screen and `splat.refreshToken` was gone. `AuthSession.refresh()` catches every failure and calls `forget()`. Renewal now runs on every load, so this matters more. Fixing it means signing out only on an answer from Cognito that refuses the token (a 4xx such as `invalid_grant`) and keeping the session on a network error or a 5xx; it needs its own requirement and tests.
