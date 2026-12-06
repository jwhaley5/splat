# Spec Delta

## Purpose

Report how big the scanned space is, in real units when the scan is aligned to the phone's measurements, so the user can check a scan against the real room.

## ADDED Requirements

### Requirement: Measure the scanned space
The job SHALL measure the trained splat and record width, depth, height and floor area in metres in its summary and in the status the app reads.

#### Scenario: Aligned scan
- **WHEN** a scan was aligned to ARKit poses and training finishes
- **THEN** the summary and status carry width, depth and height in metres, with width the longer floor side, and the floor area of the rectangle around the floor plan

#### Scenario: Any turn about the vertical
- **WHEN** the scan began facing any direction
- **THEN** the floor sides are measured along the room, not along the scan's starting direction

### Requirement: Ignore stray and faint Gaussians
The measurement SHALL ignore faint Gaussians and the outermost extremes on each axis, so floaters do not enlarge the result.

#### Scenario: Floaters present
- **WHEN** a small fraction of Gaussians lie far outside the room
- **THEN** the reported size stays close to the room's real size

### Requirement: Report proportions only when unscaled
When a scan could not be aligned, the job SHALL NOT report metres, and SHALL report only sizes in the splat's own units.

#### Scenario: Scan without poses
- **WHEN** a scan has no usable pose file
- **THEN** the result is marked as not metric and has sizes along its principal axes in model units

### Requirement: Say nothing when there is too little to measure
The job SHALL report no size when too few solid Gaussians remain.

#### Scenario: Nearly empty splat
- **WHEN** fewer than a minimum number of solid Gaussians remain
- **THEN** no size is recorded and the job still finishes

### Requirement: Show the size in the app
The review screen and the viewer SHALL show the size when it is metric.

#### Scenario: Metric size available
- **WHEN** a ready scan has a metric size
- **THEN** the review screen shows it and the viewer shows it under the scan's name

#### Scenario: Not metric
- **WHEN** the size is not metric or is missing
- **THEN** the app shows no size

### Requirement: Remember alignment in saved datasets
A saved reconstruction SHALL carry whether it was aligned, so retraining from it reports the same scale.

#### Scenario: Retrain from saved dataset
- **WHEN** a job reuses a saved reconstruction that was aligned
- **THEN** the size is reported in metres
