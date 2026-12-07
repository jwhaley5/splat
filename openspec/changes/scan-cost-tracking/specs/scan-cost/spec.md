# Spec Delta

## Purpose

Tell the owner what processing each scan actually cost, overall and for its expensive stages, so uploads and speed-ups can be judged in money.

## ADDED Requirements

### Requirement: Record the instance and its price
The processing job SHALL record the instance it ran on (id, type, Availability Zone, Spot or On-Demand) and that instance's hourly price at the time of the job.

#### Scenario: Spot instance
- **WHEN** a job runs on a Spot instance
- **THEN** the summary records the instance type, zone and the Spot price for that type in that zone when the instance launched

#### Scenario: Price lookup fails
- **WHEN** the price cannot be read
- **THEN** the job still finishes the scan, records the instance details, and marks the cost as unknown

### Requirement: Cost per stage
The job SHALL record the cost of each processing stage and of the time the instance spent booting before the job, and the total, in the scan's summary, status and table row.

#### Scenario: Ready scan
- **WHEN** a scan becomes ready
- **THEN** its status includes a cost with a value for working out camera positions, for training, for the other stages, for time before the job, and a total

### Requirement: Show measured cost in the app
The app SHALL show the measured cost of a scan and of its camera-positioning and training stages when recorded, and SHALL label the existing range estimate as an estimate for scans without a measured cost.

#### Scenario: Scan with a measured cost
- **WHEN** the owner opens Review for a scan with a recorded cost
- **THEN** the timeline shows the total and the cost next to the camera-positioning and training stages

### Requirement: Reconcile with billing
Recorded costs SHALL be checked against AWS billing data by instance id, and the billed cost SHALL replace the measured one when available.

#### Scenario: Billed cost arrives
- **WHEN** billing data for a scan's instance is available
- **THEN** the scan's cost is updated to the billed amount, including idle time, and marked as billed
