# Design (draft, to discuss)

## Context

- RoomPlan measures walls with LiDAR while the phone walks the room; `floorplan.json` carries wall lengths, door and window spans, object boxes and RoomPlan's confidence (low, medium, high) per surface.
- Apple does not publish an accuracy figure we can quote; verify this against Apple's documentation before relying on it. So any claim has to come from our own measurements.
- Error sources to expect: LiDAR range noise, drift over a long walk, flattening of walls that are not straight, trim and corners (where a wall starts is a judgement), furniture hiding the floor line, and glass or mirrors.
- The five-wall check in proposal.md is the only data so far.

## What to say

Options:

- **(a) Percentage only** ("within 5%"). Simple, but LiDAR error is mostly a fixed few centimetres, so a percentage overstates error on long walls and understates it on short ones. The 1.23 m wall had the biggest percentage (5.3%) with a 6 cm error, about the same as the 3.78 m wall.
- **(b) Absolute only** ("within 10 cm"). Matches how people use a plan (will the sofa fit), but hides that error probably grows in larger rooms, which we have not tested.
- **(c) Both, with the sample named.** A figure in cm, a figure in percent for longer walls, and what it was tested on.

**Recommendation: (c).** Draft wording, to be filled from the data and not before:

> Wall lengths are usually within about **N cm** of a tape measure, and within about **P%** on walls over 3 m. Measured on **R** rooms. A planning aid, not a survey: check any dimension that matters.

Rules for the words:

- N is the 90th percentile of absolute wall error over all measured walls, rounded up to the next 5 cm. P is the 90th percentile of relative error over walls over 3 m, rounded up to the next whole percent.
- "Usually" means 90% of measured walls, and the figure for 100% (the worst case) is kept in the report, not the app.
- No claim for door and window positions or furniture until measured separately; the app says "walls" only.
- No claim for rooms bigger than the largest measured one; the app says so if the plan is larger.
- Never "accurate" or "precise" without a number.

## Measuring reality against expectation

**Expectation.** Before any measurement, write down what we expect, so a result can surprise us: error of a few centimetres per wall, growing with wall length and walk length, worse for non-rectangular rooms, and worse for walls hidden by furniture.

**Reference.** A laser distance meter held flat against the wall at chest height, reading corner to corner, three readings per wall, median kept. A tape is a fallback only on walls under 3 m. For each wall record: where the reading started and stopped, whether furniture blocked the floor line, and the wall's confidence from `floorplan.json`.

**Sample.** At least 8 rooms before any claim: a bedroom, a bathroom, a hallway, an L-shaped room, a large open room (over 6 m on a side), a room with a lot of furniture, a bright room with big windows, and one scanned in poor light. At least 40 walls in total, at least 10 of them over 4 m.

**Scans.** Scan each room the normal way, twice, so run-to-run variation is separate from room error. Use the same phone and note its model and iOS version, because a different LiDAR sensor may differ.

**Matching.** Match plan walls to measured walls by order and approximate length, by hand, in the results file. Do not auto-match, so a mismatch cannot hide an error.

**Results.** One row per wall in `docs/floorplan-accuracy/results.csv`: room, scan id, wall index, measured m, plan m, error cm, error percent, confidence, notes. A script prints, by wall length band (under 2 m, 2-4 m, over 4 m) and overall: count, mean error, median, 90th percentile, worst, and the same for confidence high versus medium or low.

**Also measure** (separately, later): door and window widths, room area against measured length times width, and furniture position error, each with its own bar.

## Evidence bar

| Claim | Bar to ship |
| --- | --- |
| Walls within N cm | 8 rooms, 40 walls, 10 over 4 m, N from the 90th percentile |
| Within P% over 3 m | 20 walls over 3 m |
| Bigger rooms | at least 3 rooms over 6 m on a side, otherwise the caveat stays |
| Doors, windows | 20 openings measured |
| Furniture | 20 objects measured; likely only "approximate placement" |

If the numbers come out worse than the draft wording, the wording changes, not the bar.

## In the app

- A single line under the plan on the web scan page and in the app: the sentence above, filled from `accuracy.json` shipped with the release so the figures change in one place.
- Walls RoomPlan marked low or medium confidence stay dashed (already built), and the line says dashed walls are less certain.
- No accuracy sentence at all until the bar is met; until then the plan carries "Measured by Apple's RoomPlan with LiDAR" as it does today.

## Open questions

- Whether to compare against a laser meter or a measured reference object (a 2 m rod) for long walls.
- Whether error differs between a first scan and a rescan of the same room.
- Whether to let a user enter one known length to scale or check the plan.
- Wording review for any legal or store-listing concern about accuracy claims.
