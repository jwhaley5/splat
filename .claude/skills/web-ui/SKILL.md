---
name: web-ui
description: How to design, build and verify UI in the Splat Studio web client (web/, React 19 + TypeScript + Tailwind 4 + daisyUI 5, dark theme). Use for any change to web/src that renders something - new pages, layout or density changes, components, tooltips, charts, forms, uploads, empty/loading/error states - and before calling UI work done. Pairs with the `daisyui` skill (class reference) and the `dataviz` skill (charts).
---

# Splat Studio web UI

The web client is a working tool for one owner who reads scan quality numbers and compares scans. Optimise for
**information density, scannability and correctness**, not marketing polish. Every rule below exists because it
went wrong once; the "Known traps" section records how.

Read alongside:
- `daisyui` skill (`.claude/skills/daisyui/SKILL.md`): the class reference for daisyUI 5.8 (installed: `5.8.3`). Look a component up there before using it; do not write class names from memory.
- `dataviz` skill: before any chart, sparkline or stat tile.
- `/design` in the running web client: the design system (tokens, the real web components, the phone's components drawn from the same tokens). Check new UI against it.
- `openspec/changes/<change>/`: the change being built. UI work lands inside an OpenSpec change, and its tasks.md records what was verified.

## The procedure

Do these in order. Skipping 5 and 6 is how the overflow and chart bugs of 2026-12-07 shipped.

1. **Know the data before the layout.** Read the API types (`web/src/scans/types.ts`) and one real response. List every state the view can be in: loading, error, empty, partial (old scans lack fields; NaN arrives as `null`), busy (polling), signed out. Each one gets a deliberate rendering.
2. **Pick structure by the job, top to bottom by importance.**
   - What the user opened the page for goes first and largest (on the detail page: preview + quality tiles).
   - Secondary detail goes in dense label/value grids, packed in columns.
   - Long explanations go behind an info affordance; warnings stay visible.
   - One measure per chart (no dual axes); charts are wide and short.
3. **Choose daisyUI components with the discovery protocol** in the `daisyui` skill: match the meaning, read the component's rules, use its exact structure. Fall back to Tailwind utilities when no component fits. No custom CSS unless utilities cannot express it.
4. **Write it in the project's idiom** (see Conventions).
5. **Run the static checks:** `sh .claude/skills/web-ui/scripts/check-ui.sh` (from the repo root). Fix every hit or justify it in a comment at the site.
6. **Verify for real:** `cd web && npx tsc --noEmit && npx vitest run && npm run build`, then the visual pass (below). If you cannot see the page yourself (sign-in needs the owner's Google account), say so and ask the owner for a screenshot at the widths listed; do not claim it looks right.

## Layout and density rules

- **Container:** `main` is `max-w-screen-2xl`. Pages use the width: grids go to 3-4 columns on `xl`/`2xl`. A single centred column of full-width rows on a desktop is a bug.
- **Label/value data:** `dl` with `grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm`, label `text-base-content/60`, value `font-medium`. Not one card row per figure, not a fixed `12rem` label column.
- **Packing uneven cards:** `md:columns-2 xl:columns-3 [&>*]:mb-4 [&>*]:break-inside-avoid`. Use a grid only when cards are the same height.
- **Headline numbers:** a tile grid (`grid-cols-2 sm:grid-cols-3 xl:grid-cols-6`) with label (xs, muted), value (`text-lg`), optional visible warning.
- **Section titles inside cards:** `text-xs font-semibold uppercase tracking-wide text-base-content/60`. Card padding `p-4`, `card-body gap-2`.
- **Every flex/grid child that holds text gets `min-w-0`**, and text that can be long (`scan.name`, ids, file names, messages) gets `truncate` or `break-words`. Long names must never widen the page.
- **Numbers:** `tabular-nums` wherever values update or line up (timings, tables, chart readouts).
- **Responsive:** every `flex`/`grid` layout has responsive prefixes (daisyUI usage rule 5). Mobile is one column; nothing scrolls sideways at 375 px.
- **Missing data:** shows "Not recorded" in `text-base-content/40`, never `0`, never an empty cell. Formatting helpers return `null` for missing and the component decides how to show it.

## Overlays: tooltips, popovers, menus

- **Never let something hidden take up space.** daisyUI's `tooltip` (`data-tip` or `.tooltip-content`) is `position:absolute` hidden with `opacity:0`, so it still extends the page's scrollable area. Near the right edge that causes permanent horizontal scroll.
- For info notes use the project's `Info` pattern (`web/src/scans/ScanDetail.tsx`): the popup is `hidden` until `group-hover`/`group-focus-within`, positioned against the nearest `relative` ancestor (the tile, row or list item it explains) with `inset-x-0` (stretch) or `right-0 w-64 max-w-[80vw]` (end). Put `relative` on that ancestor.
- If you do use daisyUI `tooltip` (short labels on buttons in the middle of the page), pick alignment for the position: `tooltip-end` in right-hand columns, `tooltip-start` on the left, `tooltip-bottom` near the top edge. Re-check overflow.
- Every hover affordance also works on keyboard focus (`button` trigger, `aria-label` with the text) and on touch (tap focuses the button).

## Known traps (verified in daisyUI 5.8.3 CSS)

| Trap | What happens | Do instead |
|---|---|---|
| `<figure>` anywhere inside a `.card` | daisyUI sets `display:flex; align-items:center` on it, so a `figcaption` lands *beside* the content; a caption whose text changes (hover readout) resizes the chart | Use `<div>` for charts and captions inside cards; reserve `figure` for the card's top image |
| `tooltip` near a page edge | Centred popup overflows; hidden popup still causes horizontal scroll | `Info` pattern, or `tooltip-start`/`tooltip-end` |
| Hover text that changes length in a flex row | Siblings resize on every pointer move | Fixed slot: `flex-1 min-w-0` + `truncate` on the changing text, or put it on its own line |
| Chart axis from `floor(low)` to `high + step/2` | Line runs out of the plot above the top tick | Ticks from `floor(low/step)` to `ceil(high/step)` (`TrainingChart.tsx` `niceTicks`) |
| Presigned S3 links (thumbnails, downloads) | Expire after an hour; a stale tab shows broken images | `onError` swaps to a placeholder; refetch on open |
| `btn-primary` everywhere | Everything shouts | Default `btn`/`btn-outline`/`btn-ghost`; one primary action per view at most |

## Conventions in web/src

- **Stack:** React 19 function components, TypeScript strict, Tailwind 4 configured in CSS (`styles.css`: `@import "tailwindcss"; @plugin "daisyui" { themes: dark --default; }`). No `tailwind.config.js`.
- **No new dependencies** for things a few dozen lines do (charts are inline SVG). Routing uses TanStack Router (owner's choice, 2026-12-08); adding another dependency needs the owner's OK.
- **Routing:** file routes in `web/src/routes/` with TanStack Router (`__root.tsx` is the page shell). Internal links are typed `<Link to=... params=...>`; it renders a real `<a href>` and lets modified clicks (new tab) through. Use `useNavigate()` for a path built from data (`fact.learnMore`).
- **Logic out of components:** formatting and derived values live in plain `.ts` modules (`scans/format.ts`, `scans/detail.ts`, `scans/timeline.ts`) with vitest tests next to them. Components only lay out. Test every formatter against a real response trimmed into the test, including the old-scan and NaN cases.
- **Words:** plain sentences, the user's vocabulary ("frames placed", "Waiting for a GPU"), mirroring the phone (`SplatStudio/src/features/Scans/*`); when the phone has a label, reuse it exactly. Explanations say what good looks like, with thresholds taken from the code (`PARTIAL_SCAN_RATIO`, pipeline `schedule.py`), never invented.
- **Colour:** semantic tokens only (`bg-base-200`, `text-base-content/60`, `text-warning`, `badge-success`). Status colours are for status, with a text label, never colour alone. No raw hex or Tailwind palette colours (`red-500`) in components.
- **Theme source:** the scheme (Ember) is defined once in `design/tokens.json`. `node design/generate.mjs` writes `web/src/theme.css` (the daisyUI theme), `web/src/design/tokens.generated.ts` and the phone's `SplatStudio/src/theme.tokens.ts`; `npm test` fails when they are stale, and `src/design/tokens.test.ts` fails when text drops below 4.5:1. Change colours there, never in the generated files.
- **Shared parts:** `src/ui/parts.tsx` (`Panel`, `StatTile`, `FactRow`, `Info`, `StateBadge`). Scan states always render through `StateBadge`, which matches the phone's `StatusChip`. New reusable pieces go there and onto the `/design` page, so the page stays the living catalogue of both apps' components.
- **Equations:** MathML (`<math>`, rendered natively by browsers), typed in `src/writing/mathml.d.ts`; no KaTeX, MathJax, CDN scripts or web fonts. Matrices and cases need the `math mtd` spacing in `styles.css`. Posts live in `src/writing/` (registry in `posts.ts`, layout in `PostLayout.tsx`, maths in a tested `.ts`, plots with `writing/Plot.tsx`); they read as first-person engineering write-ups, not lessons.
- **Comments:** one line for why, matching the file's density.

## Visual pass

Check each of these, yourself in a browser if you can, otherwise via the owner's screenshots.

Screenshot yourself with headless Chrome against the production build (`npm run build && npx vite preview --port 4173`), not the dev server: Vite's live-reload connection stalls headless Chrome's virtual time (2 s versus a 2-minute hang). Chrome will not make a window narrower than about 500 px, so check 375 px by loading the page in a 375 px wide iframe from a page served over http (an `http` iframe inside a `file://` page stays blank). Signed-out pages (`/design`, `/writing`, `/writing/*`) can be checked this way; signed-in pages need the owner.

- [ ] Widths 375, 768, 1280 and 1920 px: no horizontal scrollbar (`document.documentElement.scrollWidth === innerWidth`), nothing clipped, no lone column with empty space beside it.
- [ ] Hover every info icon and chart in the right-most column: popups stay inside the page; nothing around them moves.
- [ ] Tab through the page: every control is reachable, focus is visible, info notes open on focus.
- [ ] States: loading skeleton, error with retry, empty, a scan missing most figures (an old one such as `room-test-1`), a running scan (polling), a failed scan.
- [ ] Longest real name and id: truncated, not wrapping the layout.
- [ ] Charts follow the `dataviz` skill: one measure per chart, crosshair readout, table view, line inside the plot.

Record what was checked (and at which widths) in the change's tasks.md.
