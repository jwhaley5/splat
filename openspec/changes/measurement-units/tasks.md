# Tasks

## 1. Formatting (no preference yet)

- [ ] 1.1 Web `scans/format.ts`: `formatLength`, `formatRoomSize`, `formatArea`, `formatSmallError`, `formatBound` taking metres and `"imperial" | "metric"`, returning text or null, each with a spoken label. Move `formatDimensions`, the alignment figure and the floor-area note onto them.
- [ ] 1.2 Tests from the design's table: 4.48 m → 14′ 8″, 4.19 m → 13′ 9″, 2.77 m → 9′ 1″, 18.8 m² → 202 ft², 3.0 cm → 1.2 in, 10 cm bound → 4 in, under a foot, whole feet (9′ 0″), 11.5″ rounding up to 1′ 0″, missing and NaN values, model-unit scans.
- [ ] 1.3 Phone `src/features/Scans/format.ts`: the same functions and the same test cases.
- [ ] 1.4 Check imperial strings at 375 px on the scan card, the detail tiles and the phone's scan list.

## 2. The preference

- [ ] 2.1 Terraform: `<prefix>-user-settings` table (partition `ownerSub`, on-demand, point-in-time recovery, encryption), the API role's read and write on it, routes `GET /me/settings` and `PUT /me/settings` behind the JWT authorizer.
- [ ] 2.2 `splat/api/handler.py`: both routes; defaults when there is no item; `PUT` accepts only `units` in `auto`, `imperial`, `metric` and refuses anything else; tests.
- [ ] 2.3 Web: resolve `auto` from `navigator.languages` with `Intl.Locale.maximize()` (US, LR, MM are imperial); a settings store fetched after sign-in; a `useUnits()` hook that returns the resolved system; tests for the resolution.
- [ ] 2.4 Phone: the device's `Locale.current.measurementSystem` from native code (`.us` imperial; `.metric`, `.uk` metric); the preference cached in SQLite; refresh on sign-in and on the menu; write locally then `PUT`, retrying on next launch.
- [ ] 2.5 Settings UI: the menu screen on the phone and the header's account menu on the web, showing what Automatic resolves to.

## 3. The floor plan

- [ ] 3.1 Web: a floor plan component drawn from `floorplan.json` (walls, openings, furniture, floors, confidence styling, warnings) as inline SVG with formatted labels, matching `floorplan.py` `to_svg`.
- [ ] 3.2 Compare it with `to_svg` on the synthetic room from `splat/pipeline/tests/test_floorplan.py`; keep `floorplan.svg` in Downloads.
- [ ] 3.3 `floor-plan-accuracy`: its claim goes through `formatBound`.

## 4. Verify

- [ ] 4.1 A US-region phone and a German-region browser on Automatic show feet and metres; picking metres on the phone shows metres on the web after a reload.
- [ ] 4.2 Data unchanged: `summary.json`, `status.json`, the table item and `floorplan.json` identical before and after switching.
