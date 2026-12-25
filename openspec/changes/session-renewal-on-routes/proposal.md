# Proposal

## Status

PROPOSED (2026-12-25). Nothing built yet.

## Why

The web client renews the access token on a reload from a `useEffect` in the root layout (`web/src/routes/__root.tsx`). That effect runs after the first paint, so a signed-in reader sees the page before the renewal finishes, and a session that has died is only noticed afterwards. It also checks `window.location.pathname` by hand to skip `/auth/callback`.

Most visitors are readers of `/writing`, who are not signed in. Renewal must never delay or change what they see. Only the pages that need a session should wait for it.

## What Changes

- The root route renews the session in `beforeLoad`, before anything renders, and does not wait for it. A failed renewal leaves the session signed out. It never redirects and never blocks a public page.
- The signed-in pages (`/` and `/scans/$id`) move under a pathless layout route, `_authed`. Its `beforeLoad` waits for the renewal, so the library or the sign-in screen is chosen with the renewed state and does not flash. Addresses do not change.
- A signed-out visitor on a signed-in page still sees the sign-in screen at the same address (as now); the renewal only decides which one appears.
- `/auth/callback` signs in instead of renewing, so it skips the renewal in the route logic, not in a component.
- The root layout's `useEffect` and its pathname check are removed.
- No new session API: `AuthSession.accessToken()` already returns the cached token while it is valid and shares one in-flight refresh (refresh tokens rotate, so two at once would fail).

## Out of scope

- Prerendering the blog for link previews and first paint (a separate change; it needs a decision on static generation).
- Handling a session that dies while someone stays on a page. Route guards only run on navigation; that belongs to the API client's 401 handling.

## Capabilities

### New Capabilities
- `web-session`: when the web client renews the signed-in session, and which pages wait for it.

## Impact

- `web/src/routes/__root.tsx` (effect replaced by `beforeLoad`), new `web/src/routes/_authed.tsx`, `index.tsx` and `scans.$id.tsx` moved to `_authed.index.tsx` and `_authed.scans.$id.tsx`, `web/src/routeTree.gen.ts` (regenerated), `web/src/routes.test.ts`, and `NotFound` in `__root.tsx`, which shows the library behind the same gate.
