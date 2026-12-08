# Proposal

## Status

IN PROGRESS (2026-12-07). Tokens, both themes, brand art and the /design page are built; control polish is next.

## Why

The phone app and the web client looked unrelated: the phone was black with an electric-blue main button and mint accents, the web client used daisyUI's stock dark theme (slate and purple). The owner wants one scheme kept consistent across both and found the controls on both lacking polish. On 2026-12-07 they compared four schemes on the same controls (/design) and chose **Ember**: warm charcoal, amber for the one main action, teal accent, with soft corners (12 px fields, 16 px cards, pill chips).

## What Changes

- `design/tokens.json` holds the colours and radii once. `design/generate.mjs` writes the web client's daisyUI theme (`web/src/theme.css`), a typed copy for the web (`web/src/design/tokens.generated.ts`) and the phone's `SplatStudio/src/theme.tokens.ts`; `--check` fails when any copy is stale and runs in `npm test`. A test fails when body, muted or subtle text, or any colour's content colour, drops below 4.5:1.
- The phone's `theme.ts` keeps its semantic names (`background`, `primary`, `danger`, ...) and takes their values from the tokens; status chips use success, info and error like the web's badges.
- The web client drops the stock theme. Scan states render through one `StateBadge` (soft tint and dot, like the phone's chip).
- `design/brand/generate_brand.py` draws the app icon, the brand mark, the splat art and the web favicon from the tokens.
- `/design` in the web client is the living design system: tokens, the real web components, and the phone's components drawn from the same tokens.

## Capabilities

### New Capabilities
- `design-system`: one source of colour and shape for both apps, and a page that shows it.

### Modified Capabilities
- None.

## Impact

- `design/`, `web/src/styles.css`, `web/src/theme.css`, `web/src/ui/parts.tsx`, `web/src/design/`, `web/index.html`, `web/public/favicon.png`.
- `SplatStudio/src/theme.ts`, `theme.tokens.ts`, `components/StatusChip.tsx`, `screens/MenuScreen.tsx`, the brand PNGs and `ios/.../AppIcon-1024.png`.
- Supersedes the colour decisions in `dark-theme-and-splat-previews`.
