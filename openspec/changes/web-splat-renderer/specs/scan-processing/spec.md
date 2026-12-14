# Spec Delta

## ADDED Requirements

### Requirement: Compress the splat for the web
The job SHALL write a compressed copy of the final splat, in the SPZ format, beside the PLY in the scan's output, and SHALL record its size and format version in the summary. It SHALL NOT convert draft splats, and a failure to write or upload only the compressed copy SHALL NOT fail an otherwise successful scan.

#### Scenario: Successful scan
- **WHEN** a scan finishes training
- **THEN** `output/scene.ply` and `output/scene.spz` both exist, and the summary records the compressed size and SPZ version

#### Scenario: Compression fails
- **WHEN** the compressed copy cannot be written or uploaded
- **THEN** the scan still becomes ready with its PLY, and the status message records that the web copy is missing

#### Scenario: Draft splat
- **WHEN** the job exports a draft during training
- **THEN** only the draft PLY is uploaded; no compressed draft is produced
