# Proposal

## Status

PROPOSED (2026-12-25). Nothing built yet. Best done after `session-renewal-on-routes`, which also edits `__root.tsx`.

## Why

The web client is a single-page app: every address serves the same `index.html`, an empty `<div id="root">` and one static `<title>`. The writing section is public and is mostly what visitors come for, and that costs it in three ways:

- Link previews (Slack, LinkedIn, X, iMessage) do not run JavaScript, so a shared post unfurls as "Splat Studio" with no title or summary.
- A reader sees a blank page until the bundle loads and runs.
- Search engines that do not render JavaScript see nothing to index.

## What Changes

- The build writes a finished HTML page for each public address: `/writing`, each `/writing/<slug>` and `/design`. Each has its content already in `#root`, its own `<title>`, a description, and Open Graph and Twitter tags (title, summary, `article` type, date, tags).
- The client hydrates that HTML instead of rebuilding it, so nothing flashes. Signed-in readers get their header after hydration, as they do now.
- The pages come from the post registry (`web/src/writing/posts.ts`). Adding a post needs no list of addresses anywhere else.
- Everything else stays a single-page app: the library, scan pages and `/auth/callback` are not prerendered and keep using the shell.
- When a site address is configured (`SITE_ORIGIN` at build time), pages also get a canonical link and `og:url`, and the build writes `sitemap.xml` and `robots.txt`. Without it those are left out, because the host is not decided yet.
- No new framework. A build step renders the existing routes with the existing router on a memory history; this proposal does not adopt TanStack Start.

## Approach (not a requirement; confirm in the spike)

1. `vite build --ssr` for a small server entry that creates the router with a signed-out stub session and an API that is never called, then renders the route to a string with the router's SSR helpers.
2. A script reads `dist/index.html`, fills `#root` and `<head>`, and writes `dist/<path>/index.html`.
3. `main.tsx` calls `hydrateRoot` when `#root` has content, `createRoot` otherwise.
4. `useSession` gets a server snapshot (signed out). It has none today, so rendering it on a server or hydrating throws.
5. Per-route titles and meta come from route `head` options, filled from the post registry.

The router's SSR API for 1.171 is not yet checked against its documentation; task 1.1 is a spike to settle that before anything else.

## Out of scope

- A share image. Covers are inline SVG drawn from data, and the big unfurlers do not accept SVG. A PNG per post needs a rasteriser or a build-time screenshot and is its own decision; until then previews carry title and summary only.
- Hosting. The host must serve `writing/<slug>/index.html` for `/writing/<slug>` and the shell for any other unknown address. Choosing and configuring it belongs to the hosting change.
- Server-side rendering of signed-in pages, or per-request rendering of any kind.

## Capabilities

### New Capabilities
- `web-prerender`: which pages the build writes as finished HTML, and what is in them.

## Impact

- `web/src/main.tsx` (hydrate or create), a new server entry and `web/scripts/prerender.*`, `web/package.json` (`build` runs the prerender after `vite build`), `web/vite.config.ts`, `web/src/auth/SignIn.tsx` (server snapshot), route files for `head` (`writing.index.tsx`, `writing.$slug.tsx`, `design.tsx`), `web/src/routes/__root.tsx` (no `window` use on the server), tests, and `README.md` build notes.
