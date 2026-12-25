# Tasks

## 1. Root route

- [ ] 1.1 Replace the `useEffect` in `__root.tsx` with a `beforeLoad` that skips `/auth/callback` and does not await `session.accessToken()` when `session.state().status` is `signedIn`.
- [ ] 1.2 Check a failed renewal leaves the session signed out inside `AuthSession` (no unhandled rejection from the unawaited call).

## 2. Signed-in layout route

- [ ] 2.1 Add `routes/_authed.tsx` whose `beforeLoad` awaits `session.accessToken()`; it does not redirect, `Authenticated` still shows the sign-in screen.
- [ ] 2.2 Move `index.tsx` to `_authed.index.tsx` and `scans.$id.tsx` to `_authed.scans.$id.tsx`; confirm the addresses are unchanged and regenerate `routeTree.gen.ts`.
- [ ] 2.3 Make `NotFound` in `__root.tsx` wait for the same renewal before it shows the library.

## 3. Verification

- [ ] 3.1 Tests in `routes.test.ts` or `session.test.ts` for: no token request without a stored session; one request across several navigations; none on `/auth/callback`; a public route resolving while the request is pending; a dead session leaving a public route in place and a signed-in route on the sign-in screen.
- [ ] 3.2 `npx tsc --noEmit`, `npm test`, `npm run build`, `sh .claude/skills/web-ui/scripts/check-ui.sh`, `openspec validate session-renewal-on-routes`.
- [ ] 3.3 Headless Chrome against the production build with the token endpoint delayed: `/writing/<slug>` renders at once; `/` waits, then shows the library; with a rejected refresh token `/` shows the sign-in screen and `/writing` is unchanged.
