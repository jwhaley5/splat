# Tasks

## 1. Spike

- [ ] 1.1 Check TanStack Router 1.171's SSR helpers and `head` support against its documentation; render `/writing/<slug>` to a string from a Node script with a memory history and a signed-out stub session. Record what worked here. If the router cannot do this without Start, stop and revisit the approach before going on.
- [ ] 1.2 Check that every post and `Plot.tsx` render on a server by actually rendering them. Read 2026-12-25 (not yet rendered): of the files under `writing/`, `ui/` and `design/`, only `SplatViewerFigures.tsx` uses a browser API, and none of it runs while rendering. Its `window.setTimeout` (line 337) is inside `run`, wired to a button's `onClick`; its one canvas draws from a `useEffect` (line 32), which does not run on a server.

## 2. Make the app renderable twice

- [ ] 2.1 `useSession` gets a server snapshot returning a signed-out state; `session.test.ts` or a new test covers it.
- [ ] 2.2 `__root.tsx` and the route files read nothing from `window` while rendering or in `beforeLoad` (use the router's `location`).
- [ ] 2.3 `main.tsx` uses `hydrateRoot` when `#root` has children, `createRoot` otherwise. Keep the missing-settings message path as it is.

## 3. Head tags

- [ ] 3.1 `head` on `writing.index.tsx`, `writing.$slug.tsx` and `design.tsx`: title and description; for a post also `og:*`, `twitter:*`, `article:published_time` and `article:tag` from the registry. Unknown slug keeps the generic head.

## 4. Build step

- [ ] 4.1 Server entry and `scripts/prerender`, wired into `npm run build` after `vite build`. Addresses come from the registry. Output `dist/writing/index.html`, `dist/writing/<slug>/index.html`, `dist/design/index.html`; `dist/index.html` stays the shell.
- [ ] 4.2 Fail the build, naming the address, when a page throws.
- [ ] 4.3 With `SITE_ORIGIN` set: canonical, `og:url`, `sitemap.xml`, `robots.txt`. Without it none are written.
- [ ] 4.4 README: how the build works, what the host must do (serve `<path>/index.html`, fall back to the shell), and that previews have no image yet.

## 5. Verification

- [ ] 5.1 Tests: the registry's addresses match the files written; a post's head carries its title, summary and date; the site-address cases; a throwing post fails the build.
- [ ] 5.2 `npx tsc --noEmit`, `npm test`, `npm run build` on a clean checkout with no `config.json`, `sh .claude/skills/web-ui/scripts/check-ui.sh`, `openspec validate prerender-public-pages`.
- [ ] 5.3 Serve `dist/` statically: `curl` a post shows its text and tags; headless Chrome with JavaScript off shows the post; with it on, no hydration warning in the console, no layout shift, and a stored session still gets its header.
- [ ] 5.4 Paste a post's address into a link-preview checker once a host exists (not possible before hosting).
