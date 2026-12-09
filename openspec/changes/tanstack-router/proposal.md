# Proposal

## Status

DONE (2026-12-08). The web client uses TanStack Router for every page.

## Why

The web client's pages were chosen by a hand-written path parser in `web/src/route.ts`. It handled five pages and a scan id, but every new page meant another branch in `App.tsx`, and links were plain anchors with a click handler that had to repeat the modified-click rule. The owner's other web apps use TanStack Router's file routes (see `~/dev/remarketing/vmf.rmktg.homebase/frontend`), so the scan app should follow the same shape: one file per route, typed links with params, and the router owning history, trailing slashes and scroll restoration.

## What Changes

- Install `@tanstack/react-router` and `@tanstack/router-plugin`; the Vite plugin generates `src/routeTree.gen.ts` from `src/routes/`.
- Replace `src/route.ts` and the route branch in `App.tsx` with file routes:
  - `src/routes/__root.tsx`: header, session, sign-in error provider, `<Outlet />`, and the not-found fallback to the library.
  - `src/routes/index.tsx`: the scan library, behind sign-in.
  - `src/routes/scans.$id.tsx`: a scan detail page, behind sign-in; ids that the API would reject are `notFound()`.
  - `src/routes/design.tsx`: the design system, public.
  - `src/routes/writing.tsx` + `writing.index.tsx` + `writing.$slug.tsx`: the writing index and posts, public; invalid slugs are `notFound()`, missing but well-formed slugs keep the existing short note.
  - `src/routes/auth.callback.tsx`: completes the Cognito code exchange and replaces the callback entry with the page the user came from.
- Move the sign-in screen, session hook and user avatar to `src/auth/SignIn.tsx`, where the scan pages' `Authenticated` gate can share them.
- Use `<Link>` for internal links (`ScanCard`, `WritingIndex`, `PostLayout`, `ScanDetail`) and the router's `navigate` for the two data-built links (`fact.learnMore`, the callback's return path).
- `router.ts` registers the router for typed `to`/`params`, preloads on intent, and enables scroll restoration.

## Capabilities

### New Capabilities

- `web-routing`: file-based routes, typed links, and a single place for the page shell.

## Impact

- `web/package.json`, `web/package-lock.json`, `web/vite.config.ts`.
- `web/src/routes/` (new), `web/src/router.ts` (new), `web/src/routeTree.gen.ts` (generated), `web/src/routeParams.ts` (new), `web/src/auth/SignIn.tsx` (new).
- `web/src/App.tsx`, `web/src/scans/ScanCard.tsx`, `web/src/scans/ScanDetail.tsx`, `web/src/ui/parts.tsx`, `web/src/writing/PostLayout.tsx`, `web/src/writing/WritingIndex.tsx`.
- `web/src/route.ts` and `web/src/route.test.ts` removed; `web/src/routes.test.ts` covers matching and address shapes.
