# scan-alignment Specification

## Purpose

Give a reconstructed scan real-world scale and a known up direction by fitting it to the camera path the phone measured with ARKit.

## Requirements

### Requirement: Scale and orient a reconstruction from ARKit poses
When a scan has an ARKit pose file, the job SHALL fit the reconstruction's camera positions to the phone's measured positions and apply the fit before training, so the splat is in metres with gravity along a known axis.

#### Scenario: Aligned scan
- **WHEN** enough frames can be matched to ARKit poses and the two camera paths agree closely
- **THEN** the reconstruction is scaled, rotated and shifted into real-world units and the summary records the scale, the residual error in metres and the frames used

#### Scenario: Orientation convention
- **WHEN** a scan is aligned
- **THEN** its up direction is along negative Y, matching the convention splat viewers expect

### Requirement: Match frames to poses by time
The job SHALL pair each placed frame with the ARKit pose recorded at the frame's time in the video, ignoring poses recorded while tracking was unreliable.

#### Scenario: Unreliable tracking
- **WHEN** a pose was recorded while ARKit reported tracking as unavailable or relocalizing
- **THEN** it is not used for the fit

### Requirement: Refuse an untrustworthy fit
The job SHALL NOT apply an alignment unless it has enough paired frames, a camera path that is not a straight line, and a small residual relative to the path's extent, and SHALL drop frames where the two paths disagree before judging the fit.

#### Scenario: Not enough evidence
- **WHEN** the fit fails any of these checks
- **THEN** the splat is still produced, unaligned, and the summary says it was not aligned

#### Scenario: A few bad frames
- **WHEN** a small number of frames disagree with the phone's path
- **THEN** they are excluded and the fit is made from the rest

### Requirement: Work without poses
The job SHALL produce a splat for a scan that has no pose file, without real-world scale.

#### Scenario: Damaged pose file
- **WHEN** the pose file has truncated or malformed lines, or alignment fails for any reason
- **THEN** unreadable lines are skipped and the splat is still produced, unaligned if the remaining poses cannot be trusted

#### Scenario: Camera-mode scan
- **WHEN** a scan was recorded without ARKit
- **THEN** processing completes and the summary does not claim real-world scale
