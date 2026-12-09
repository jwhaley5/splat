# Proposal

## Status

PLANNED (owner, 2026-12-08). The owner wants feet and inches in the UI and called it "the first sort of user preference thing that we should try and get right". Decided with the owner the same day: by default units follow the region (US phones and browsers show feet and inches, others metres) until the user picks one, and a picked unit syncs between the phone and the web; imperial reads as feet and inches rounded to the inch (14′ 8″ × 13′ 9″, 9′ 1″ high), areas in ft², small errors in inches (1.2 in). Nothing is built.

## Why

Everything Splat Studio measures is shown in metres today: a scan's size, its floor area, the ARKit alignment error and every wall on the floor plan. The owner and the people they show it to think in feet and inches; the owner's own tape measurements in `floor-plan-accuracy` were taken in feet and inches and converted by hand. It is also the app's first setting that belongs to the person rather than to a scan, so how it is stored, defaulted and synced sets the pattern for the ones after it.

It is not too late. Every length is stored in metres (`summary.json`, `status.json`, the scans table, RoomPlan's `room.json`, `floorplan.json`), and only five places turn a length into text: the web's `formatDimensions` and two figures in `scans/detail.ts`, the phone's `formatDimensions`, and the labels the pipeline draws into `floorplan.svg`.

## What Changes

- **Metres stay the only stored unit.** The pipeline, the API, the table and every saved file keep metres; units are a display choice.
- **A units preference per account:** automatic (the default), feet and inches, or metres. Automatic follows the device's region; a picked unit is saved to the account and both apps use it.
- **One formatting rule set, mirrored in both apps** (`format.ts` on the web and the phone, tested against the same cases): lengths, heights, areas and small errors in either system, rounding no finer than the measurement supports.
- **The floor plan's labels follow the preference.** The web page draws the plan from `floorplan.json` instead of showing the pipeline's SVG, whose labels are baked in metres. The SVG stays as the downloadable file.
- **Settings:** a units choice on the phone's menu and in the web header's account menu.
- **Accuracy wording** from `floor-plan-accuracy` ("within about N cm") follows the preference too, rounded up so it never understates.
- Not changed: the writing posts. They quote the pipeline's own values as engineering write-ups and stay in metres.

## Capabilities

### New Capabilities
- `measurement-units`: how lengths and areas are shown, and the per-account preference that decides it.

### Modified Capabilities
- None in `openspec/specs/`. The unarchived `floor-plan` and `floor-plan-accuracy` changes gain a dependency: their labels and claim go through this change's formatter.

## Impact

- Web: `scans/format.ts` and `scans/detail.ts` (formatting), a floor plan component drawn from `floorplan.json`, the header's account menu, a settings hook; `api.ts` gains settings calls.
- Phone: `src/features/Scans/format.ts`, the menu screen, a settings store (cached locally for offline use), and the device's measurement system from native code (`Locale.current.measurementSystem`).
- API: `GET /me/settings` and `PUT /me/settings` in `splat/api/handler.py`, validated to known values.
- Infra: a `user-settings` DynamoDB table keyed by `ownerSub`, the API role's access, two routes.
- Pipeline: none required. `floorplan.svg` keeps metric labels as a download.
