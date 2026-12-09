# Tasks

## 1. Install and wire the router

- [x] 1.1 DONE 2026-12-08: `@tanstack/react-router` 1.171.0 and `@tanstack/router-plugin` 1.170.1, pinned like the project's other dependencies.
- [x] 1.2 DONE: the Vite plugin generates `src/routeTree.gen.ts` from `src/routes/`; the generated file is committed. `router.ts` registers the router for typed links, preloads on intent and enables scroll restoration.
- [x] 1.3 DONE: `App.tsx` only renders `RouterProvider` with the session and API context.

## 2. Move the pages onto file routes

- [x] 2.1 DONE: `__root.tsx` keeps the header, session refresh, sign-out, user avatar and `<Outlet />`; unknown addresses render the library through `notFoundComponent`, as the old parser did.
- [x] 2.2 DONE: `/` (library) and `/scans/$id` (detail) sit behind the shared `Authenticated` gate. Bad scan ids (`handler.py`'s `SCAN_ID` shape) are `notFound()`; extra path segments are a splat and therefore not found.
- [x] 2.3 DONE: `/design` and `/writing` are public. `/writing/` and `/writing`, and `/writing/$slug`, keep the old behaviour: a well-formed slug with no post shows "There is no post at this address"; a malformed slug is the library.
- [x] 2.4 DONE: `/auth/callback` completes the PKCE exchange, replaces the callback history entry, and hands a failure message to the sign-in screen through a small context provider.
- [x] 2.5 DONE: internal links use `<Link>` (modified clicks still open a new tab); `fact.learnMore` uses `navigate({ href })` because its path comes from the data module.

## 3. Verification

- [x] 3.1 DONE: `npx tsc --noEmit`, `npm test` (39 tests), `npm run build`, and `sh .claude/skills/web-ui/scripts/check-ui.sh` (no hits).
- [x] 3.2 DONE: headless Chrome against the production build: `/` and `/scans/abc` show the sign-in screen; `/design`, `/writing` and `/writing/umeyama` render; `/nowhere`, `/scans/a/b`, `/scans/bad%20id` and `/writing/Bad_Slug` fall back to the library; `/auth/callback` shows the failure message. Header link to `/writing`, post link and browser Back all change the URL as expected; no console errors.
- [x] 3.3 DONE: 375, 768, 1280 and 1920 px on `/design`, `/writing` and `/writing/umeyama`: no horizontal overflow.
- [ ] 3.4 The signed-in pages (library cards, scan detail, a real sign-in round trip) still need the owner's Google account; not visually checked.
