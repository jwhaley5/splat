# Spec Delta (draft)

## ADDED Requirements

### Requirement: A real frame as the scan's picture
Each finished scan SHALL have a preview and a thumbnail taken from the best real frame of its recording, at the recording's resolution and upright, and SHALL keep a render of the splat from the same camera for comparison.

#### Scenario: Finished scan
- **WHEN** a scan's job finishes
- **THEN** its preview and thumbnail are the chosen real frame, and its render from the same camera is stored beside them with that view's PSNR

#### Scenario: No frame qualifies
- **WHEN** no placed frame is sharp and well exposed enough
- **THEN** the sharpest placed frame is used, and the scan is never left without a picture because of the score

### Requirement: A 360 view of the splat
Each finished scan SHALL have a 360 view chosen by how it was captured: a 360 photo and pan for a space scanned from inside, an orbit for an object scanned from around it, each with a sprite sheet for scrubbing.

#### Scenario: Room scanned from inside
- **WHEN** the cameras point away from the centre of the camera path
- **THEN** the job stores a 360 photo from the middle of the path, a pan video and a sprite sheet

#### Scenario: Object scanned from around it
- **WHEN** the cameras converge on a point
- **THEN** the job stores an orbit video and a sprite sheet

#### Scenario: Rendering fails
- **WHEN** the 360 cannot be rendered
- **THEN** the scan is still ready, without a 360
