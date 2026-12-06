# scan-processing Specification

## Purpose

Turn an uploaded scan video into a Gaussian splat in the cloud, with clear quality gates, plain-language failures and a status record that always says where the work is.

## Requirements

### Requirement: Produce a splat from a scan video
The system SHALL turn an uploaded scan video into a Gaussian splat file and a summary record in the scan's output location.

#### Scenario: Successful scan
- **WHEN** a scan video is processed successfully
- **THEN** the scan's output holds the splat (PLY) and a summary with frame counts, training figures and timings, and its status becomes ready

### Requirement: Select sharp frames
The job SHALL sample frames densely and keep the sharpest frame in each time window, up to a configured number of frames.

#### Scenario: Blurry stretch
- **WHEN** part of the video is blurry
- **THEN** frames from that stretch are chosen only if they are the sharpest in their window

#### Scenario: Too short or too few frames
- **WHEN** the video is shorter than ten seconds or yields fewer than thirty frames
- **THEN** the job fails with a message asking for a longer scan

### Requirement: Reconstruct camera positions across all frame pairs
The job SHALL reconstruct camera positions by matching every frame against every other frame, using the GPU when one is available.

#### Scenario: Revisited area
- **WHEN** the camera returns to a place it saw earlier in the scan
- **THEN** frames from both visits can be matched to each other

### Requirement: Gate on reconstruction quality
The job SHALL fail, without training, when too few frames could be placed, and SHALL tell the user why in plain language.

#### Scenario: Too few frames registered
- **WHEN** fewer than the configured share of frames are placed in the largest reconstruction
- **THEN** the job fails with a message giving the counts and advice on filming slower with more overlap

#### Scenario: No reconstruction
- **WHEN** no reconstruction can be built
- **THEN** the job fails with a message about slower movement, more overlap and more light

### Requirement: Train and evaluate the splat
The job SHALL train a Gaussian splat from the placed frames, hold out a share of frames for evaluation, and record the evaluation score in the summary.

#### Scenario: Training completes
- **WHEN** training finishes
- **THEN** the summary records the number of Gaussians, training views, held-out views and the evaluation score

#### Scenario: Out of memory or divergence
- **WHEN** training runs out of GPU memory or its loss stops being finite
- **THEN** the job fails with a plain-language message and does not retry

### Requirement: Publish status at every stage
The job SHALL write a status record when each stage starts and when the job finishes, including when each stage started and ended, so the app can show progress and timings.

#### Scenario: Stage change
- **WHEN** the job moves from one stage to the next
- **THEN** the status record names the new stage, closes the previous stage with an end time, and keeps the full stage history

#### Scenario: Failure
- **WHEN** a stage fails
- **THEN** the status record is failed, marks the failing stage, and carries a message safe to show to the user

#### Scenario: Progress during training
- **WHEN** training is running
- **THEN** the status message reports steps completed out of the total at regular intervals

### Requirement: Retry only infrastructure failures
The system SHALL retry a job only when the instance was lost, and SHALL NOT retry jobs that failed because of the scan.

#### Scenario: Spot capacity reclaimed
- **WHEN** the machine running a job is reclaimed
- **THEN** the job is retried once

#### Scenario: Bad scan
- **WHEN** a job fails a quality gate
- **THEN** it is not retried

### Requirement: Keep reconstruction results for retraining
The job SHALL save the reconstructed frames and camera positions so training can be repeated without reconstructing again.

#### Scenario: Retrain
- **WHEN** a job is started in reuse mode for a scan with saved results
- **THEN** it skips download, frame selection and reconstruction and trains from the saved results

### Requirement: Bound compute and time
The system SHALL cap total GPU compute, limit each job's running time, and run no instances when no jobs are waiting.

#### Scenario: Runaway job
- **WHEN** a job runs past its time limit
- **THEN** it is stopped

#### Scenario: Idle system
- **WHEN** no jobs are queued or running
- **THEN** no GPU instances are running

### Requirement: Publish a draft splat while training continues
The job SHALL export a rough splat at an early training step, make it available to the app, and delete it once the final splat is saved.

#### Scenario: Draft during training
- **WHEN** training passes the draft step
- **THEN** the job uploads a draft splat, records the step it came from in the status record, and keeps training

#### Scenario: Training finishes
- **WHEN** the final splat is saved
- **THEN** the draft is removed and the status record no longer reports one

### Requirement: Expire saved reconstruction results
The system SHALL delete a scan's saved reconstruction results (the chosen frames and camera positions) a fixed number of days after they are written.

#### Scenario: Results age out
- **WHEN** saved reconstruction results are seven days old
- **THEN** they are deleted and a retrain for that scan falls back to reconstructing again

