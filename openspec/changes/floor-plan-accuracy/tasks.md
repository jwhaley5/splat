# Tasks

DRAFT (2026-12-09). Decide first, measure second, say third.

## 1. Decide

- [ ] 1.1 Owner: review the draft wording and the evidence bar in design.md (the 90th percentile rule, the sample size, "walls" only).
- [ ] 1.2 Owner: buy a laser distance meter; pick the 8 or more rooms and the phone to scan with.

## 2. Measure

- [ ] 2.1 Write `docs/floorplan-accuracy/protocol.md` from design.md: how to place the meter, three readings, what to record. Verify by a dry run on one wall.
- [ ] 2.2 Write the expectation (design.md) into the results file header before measuring.
- [ ] 2.3 Add the five walls from proposal.md as the first rows, marked "tape, rough".
- [ ] 2.4 Scan and measure each room twice. Verify each row has measured, plan, confidence and notes.
- [ ] 2.5 Do a separate pass for doors and windows, then furniture, with their own bars.

## 3. Report

- [ ] 3.1 `splat/pipeline/tools/accuracy_report.py`: reads results.csv, prints counts, mean, median, 90th percentile and worst by length band and by confidence. Verify with pytest on a small fixture.
- [ ] 3.2 Compare the result with the expectation and write what surprised us in `docs/floorplan-accuracy/report.md`.
- [ ] 3.3 If an error is large for one cause (trim, furniture, a long walk), file it against `floor-plan` task 2.4.

## 4. Say it

- [ ] 4.1 Only if the bar is met: fill `accuracy.json` (N, P, rooms, walls, date, phone model) and show the sentence under the plan in web and app. Verify by a screenshot and that the numbers match the report.
- [ ] 4.2 If the bar is not met: ship no sentence, record why, and list what more data is needed.
- [ ] 4.3 Re-run the measurements after any change to the capture flow or the RoomPlan version, and update `accuracy.json`.
