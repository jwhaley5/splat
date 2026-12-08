# Spec Delta (draft)

## ADDED Requirements

### Requirement: Revised splats with the original kept
The owner SHALL be able to upload a revised splat for a scan with a note; it SHALL be stored as a new revision, the job's splat SHALL stay as revision 0, and exactly one revision SHALL be current.

#### Scenario: Upload a revision
- **WHEN** the owner uploads a cropped splat with the note "cropped out the whiteboard"
- **THEN** it becomes a new revision listed with its note, and the original is still listed and downloadable

#### Scenario: Choose the current revision
- **WHEN** the owner makes an earlier revision current
- **THEN** the phone and the web open that revision from then on

### Requirement: Files attached to a scan
The owner SHALL be able to attach other files to a scan with a label and download them from the scan's page.

#### Scenario: Attach a file
- **WHEN** the owner attaches a PDF labelled "measured drawing"
- **THEN** it is listed on the scan's page with its label, size and date, for the owner only
