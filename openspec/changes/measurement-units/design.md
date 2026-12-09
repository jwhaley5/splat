# Design

## Context

Lengths reach the screen in five places, all from metres:

| Where | Shows |
|---|---|
| `web/src/scans/format.ts` `formatDimensions` | `4.48 × 4.19 m, 2.77 m high` |
| `web/src/scans/detail.ts` `alignmentFact` | `3.0 cm over 189 frames` |
| `web/src/scans/detail.ts` Room section | `Floor area 18.8 m².` |
| `SplatStudio/src/features/Scans/format.ts` `formatDimensions` | the same string as the web |
| `splat/pipeline/src/splat_pipeline/floorplan.py` `to_svg` | wall lengths, area and wall height drawn into the SVG |

The web shows `floorplan.svg` as an image on the scan page; the phone does not show the plan yet. There is no per-user store: the scans table is keyed by `scanId` with a `by-owner` index, and the `credits` and `push-notifications` proposals each plan their own table keyed by `ownerSub`.

## Decisions

### Store metres, convert only for display

Every stored value stays in metres, and nothing is converted before the last step. Conversion is exact (1 in = 0.0254 m; 1 ft² = 0.09290304 m²), and rounding happens once, on the way to text, so switching units never compounds rounding.

### Three values, resolved on each device

The preference is `"auto" | "imperial" | "metric"`, default `"auto"`.

- **Phone:** `auto` reads `Locale.current.measurementSystem` from native code. `.us` is imperial; `.metric` and `.uk` are metric. The UK's system mixes miles with metric room sizes, and its plans are drawn in metres, so `.uk` maps to metric (an assumption; revisit if a UK user asks).
- **Web:** browsers expose no measurement system. `auto` takes the first of `navigator.languages`, fills in its region with `Intl.Locale.maximize()` (so a bare `en` becomes `en-Latn-US`), and treats regions `US`, `LR` and `MM` as imperial: the regions CLDR lists for the US system.
- `auto` is resolved on each device, so a US phone and a German laptop both on `auto` may differ. A picked unit is the same everywhere. The settings menu shows what `auto` resolves to here ("Automatic (feet and inches)").

### Formatting

One pure module per app, `format.ts`, kept identical in behaviour and tested with the same cases. Each formatter takes metres and the resolved system and returns text, or null when the value is missing (the page shows "Not recorded").

| Quantity | Metric | Imperial |
|---|---|---|
| Room size | `4.48 × 4.19 m, 2.77 m high` | `14′ 8″ × 13′ 9″, 9′ 1″ high` |
| Wall length (plan) | `4.36 m` | `14′ 4″` |
| Floor area | `18.8 m²` | `202 ft²` |
| Small error (alignment) | `3.0 cm` | `1.2 in` |
| Accuracy claim | `within about 10 cm` | `within about 4 in` |

- Lengths in imperial round to the nearest whole inch, then split into feet and inches (176 in → 14′ 8″). A length under a foot shows inches only (`8″`); a whole number of feet keeps the zero (`9′ 0″`) so columns line up.
- Primes, not quotes: ′ (U+2032) and ″ (U+2033). Screen readers say "prime", so each value also carries an accessible label in words ("14 feet 8 inches").
- Areas round to whole ft² (one decimal of m² is about 1 ft²).
- Small errors under a foot show decimal inches to one place; they are measurements of fit, not of the room, and are compared with each other.
- An accuracy claim is an upper bound, so its conversion rounds **up** to the next whole inch (10 cm = 3.94 in → 4 in), never to the nearest.
- No fractions of an inch anywhere: sizes are not validated to better than a few centimetres (`floor-plan-accuracy`), and 14′ 8½″ would promise more than the scan knows.
- Scans without metric scale keep "model units" and are not converted.

### The floor plan is drawn by the client

The pipeline's SVG has its labels baked in metres, so a preference cannot reach them. `floorplan.json` already holds everything the SVG shows (walls, doors, windows, openings, furniture corners, floor outlines, lengths, heights, confidence, warnings) in plan coordinates and metres. The web scan page draws the plan from it as inline SVG, with labels from the formatter; the drawing follows `to_svg` so the two look alike. `floorplan.svg` stays in Downloads, in metres, as a file to share.

Alternatives considered: the pipeline writing one SVG per system (doubles files and needs a re-run for every new format); drawing the SVG without labels and overlaying text (fragile positioning in an image). Drawing from data also lets the plan use the theme and the info notes like the rest of the page.

### Where the preference lives

A `<prefix>-user-settings` DynamoDB table: partition key `ownerSub`, one item per user, `{ units, updatedAt }`, on-demand, point-in-time recovery, encryption at rest. Later preferences add attributes to the same item.

The scan API gains `GET /me/settings` (defaults when there is no item) and `PUT /me/settings` (accepts only known keys and values; unknown keys are refused, not stored). Both use the JWT authorizer and the token's `sub`, like every scan route.

Alternatives considered: a Cognito custom attribute (no table, and it arrives in the ID token), but writing it needs the `aws.cognito.signin.user.admin` scope added to both clients and every future preference would become a user-pool schema change; per-device storage only (simplest, but the owner wants a picked unit to sync).

### Clients

- **Phone:** the preference is cached in the local SQLite database, so scans show in the right units offline and before the first request returns; it refreshes on sign-in and on opening the menu. Changing it writes locally first, then `PUT`s; a failed write retries on the next launch.
- **Web:** fetched once after sign-in and held in a small store next to the session; the account menu in the header changes it. Until the fetch returns, `auto` is used, so a US browser never flashes metres.
- Both read the resolved system through one hook, so a component never sees `"auto"`.

## Risks

- **Two formatters drift.** Mitigation: the same table of cases in both test suites, as `format.ts` already mirrors today.
- **Locale guess on the web is wrong** for someone in the US with a non-US browser language. Mitigation: the menu shows what Automatic chose and one tap fixes it, saved to the account.
- **Imperial text is wider** (`14′ 8″ × 13′ 9″` is longer than `4.48 × 4.19 m`). Check the scan card, the tiles and the plan labels at 375 px.
- **The plan redraw diverges from `to_svg`.** Mitigation: draw both for the synthetic room in `test_floorplan.py` and compare by eye once; keep the SVG download.

## Open questions

- Should the phone's scan screen (RoomPlan's live view) also show imperial? Apple's RoomPlan UI follows the device locale on its own; confirm on a device.
- Does the web header have room for an account menu at 375 px, or does the preference sit on a settings page?
