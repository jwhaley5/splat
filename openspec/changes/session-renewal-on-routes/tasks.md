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
- [ ] 3.3 Headless Chrome against the production build with the token endpoint delayed: `/writing/<slug>` renders at once; `/` waits, then shows the library; with a rejected refresh token `/` shows the sign-in screen and `/writing` is unchanged.
