# Spec Delta

## Purpose

Say only what the measurements support about how close a floor plan is to the room, and keep the measurements so the claim can be checked.

## ADDED Requirements

### Requirement: Accuracy claims come from measured evidence
The app SHALL state a floor-plan accuracy figure only when measurements meeting the evidence bar support it, and the figure SHALL be derived from them by the stated rule.

#### Scenario: Not enough data
- **WHEN** fewer than 8 rooms or 40 walls have been measured
- **THEN** the app shows no accuracy figure

#### Scenario: Figure from the data
- **WHEN** the bar is met
- **THEN** the centimetre figure is the 90th percentile of absolute wall error rounded up to the next 5 cm, and the percentage figure is the 90th percentile of relative error on walls over 3 m rounded up to the next whole percent

### Requirement: Claims are scoped to what was measured
The wording SHALL name what was measured and how many, and SHALL NOT extend to anything not measured.

#### Scenario: Walls only
- **WHEN** only wall lengths have been measured
- **THEN** the wording says walls and says nothing about doors, windows or furniture

#### Scenario: Larger than tested
- **WHEN** the plan's longest wall is longer than any measured wall
- **THEN** the wording says the figures were tested on smaller rooms

#### Scenario: Not a survey
- **WHEN** the figure is shown
- **THEN** it is labelled a planning aid and tells the user to check any dimension that matters

### Requirement: Measurements are recorded and reproducible
Each reference measurement SHALL be recorded with its method and the plan value it was compared with.

#### Scenario: A row per wall
- **WHEN** a wall is measured
- **THEN** results.csv has its room, scan id, measured length, plan length, error in cm and percent, RoomPlan confidence and notes

#### Scenario: Expectation first
- **WHEN** a new round of measurements starts
- **THEN** the expected error is written down before the first measurement

#### Scenario: Report is computed
- **WHEN** the report script runs
- **THEN** it prints count, mean, median, 90th percentile and worst error by wall-length band and by confidence, from results.csv alone
