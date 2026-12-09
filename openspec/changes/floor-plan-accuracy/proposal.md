# Proposal

## Status

DRAFT, to discuss (2026-12-09). Nothing is built. This decides what the app may say about floor-plan accuracy, and how we measure before saying it. It builds on `floor-plan` (the RoomPlan capture and the SVG).

## Why

The first real scan of a living room produced a plan the owner called "incredible". Hand-tape checks of five walls (one room, one person, a bending tape) gave:

| Wall (plan label) | Tape | Plan | Plan minus tape |
| --- | --- | --- | --- |
| 0.72 m | 2 ft 4.5 in = 0.724 m | 0.72 m | -0.4 cm (-0.5%) |
| 2.55 m | 8 ft 5 in = 2.565 m | 2.55 m | -1.5 cm (-0.6%) |
| 4.36 m | about 171 in = 4.343 m | 4.36 m | +1.7 cm (+0.4%) |
| 3.78 m | 147 in = 3.734 m | 3.78 m | +4.6 cm (+1.2%) |
| 1.23 m (door wall, closed door) | 3 ft 10 in = 1.168 m | 1.23 m | +6.2 cm (+5.3%) |

So: every wall within 6.2 cm and within 5.3%, four of five within 1.2%. That is encouraging and not yet a claim: one room, five walls, a tape that sagged on the long walls (sag makes a tape read long, so it cannot explain a long plan), and unknown start and stop points on the short wall.

Words in the app become promises. "Accurate to 10 cm" is a different promise from "within 5%", and the evidence supports neither until it is wider. Decide the wording and the evidence bar first, then ship the words.

## What Changes

- **Decide the claim** (design.md): lead with an absolute error in centimetres, add a percentage, say what it was tested on, and say it is an estimate for planning, not a survey.
- **A measurement protocol** (design.md): a laser distance meter, several rooms and shapes, a results file in the repo, and an error report computed from it.
- **An evidence bar** per claim, so a sentence ships only when enough rooms support it.
- **Show it in the app** only after the bar is met: a short note under the plan.
- Letting a user type one known length to check the plan is a possible later feature, out of scope here.

## Capabilities

### New Capabilities
- `floor-plan-accuracy`: what the app says about plan accuracy, and the measured evidence that must exist before it says it.

### Modified Capabilities
- None. `floor-plan` keeps its behaviour.

## Impact

- Docs and data: `docs/floorplan-accuracy/` (protocol, results CSV, report).
- Pipeline: a small script that summarises results.csv.
- Web and app: one line of text near the plan, after the bar is met.
- Owner: a laser meter (about $30-60), time in 8 or more rooms.
