# Spec Delta

## ADDED Requirements

### Requirement: Search the training settings on saved scans
The pipeline SHALL be able to search its training settings against held-out views of scans whose COLMAP dataset is already saved, without reading a video or running COLMAP, and SHALL leave those scans, their splats and their status unchanged.

#### Scenario: A trial starts from today's behaviour
- **WHEN** a search begins
- **THEN** its first trial uses the settings a normal scan uses, and that score is the baseline the rest are compared with

#### Scenario: A setting wins only by more than noise
- **WHEN** a trial scores higher than the best so far by no more than the noise margin
- **THEN** it is recorded but the best settings do not change

#### Scenario: A failed trial
- **WHEN** a trial runs out of GPU memory or fails to train
- **THEN** it is recorded as failed, is never tried again, and the search goes on; only a failure of the starting settings stops the run

#### Scenario: Resuming
- **WHEN** a run is submitted again under the same name
- **THEN** it continues from its saved trials, step size and log instead of starting over

### Requirement: Check that a short-run gain holds
After searching, the job SHALL train the starting settings and the best settings for the full step count on the first scan and record both.

#### Scenario: The best settings are the defaults
- **WHEN** no trial beat the baseline
- **THEN** one full-length run is recorded for both and the result says so

### Requirement: Record the run so it can be written up
Each run SHALL keep, in S3, its search rules, setting bounds, the GPU and library versions, each scan's training and held-out view counts and point count, a timestamped log of every step, and every trial with its settings, pass, step size, score, held-out PSNR and SSIM, Gaussian count and time.

#### Scenario: Export for a post
- **WHEN** the run's record is exported
- **THEN** the file holds numbers only, scan ids are replaced by "scan A", "scan B", and no frame, render or splat is written

### Requirement: The score is not presented as more than it is
Any write-up of a run SHALL say that the score measures held-out frames of the same video, and SHALL NOT claim better-looking splats unless the best settings' splat has been looked at in a viewer.

#### Scenario: Gain in score, none to the eye
- **WHEN** the best settings score higher but the splat does not look better
- **THEN** the write-up reports that, and the defaults are not changed
