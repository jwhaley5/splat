# Spec Delta (draft)

## Purpose

Let the owner decide what leaves the phone and when cloud GPU work starts, make a wrong scan cheap to stop, and give an honest range for how long rendering will take.

## ADDED Requirements

### Requirement: A finished scan waits on the phone
After a recording is saved, the app SHALL keep the scan on the device in a "ready to send" state and SHALL NOT upload it or start cloud processing until the owner sends it, unless the owner has turned on automatic sending.

#### Scenario: Recording finishes
- **WHEN** a recording finishes and is saved
- **THEN** its Review screen shows it as ready to send, and nothing has been uploaded

#### Scenario: App closed while ready
- **WHEN** the app is closed and reopened with a scan ready to send
- **THEN** the scan is still on the device and still ready to send

#### Scenario: Discard
- **WHEN** the owner discards a scan that was never sent
- **THEN** its recording and local record are deleted, and nothing is left in the cloud

### Requirement: Show what will be sent
Before sending, Review SHALL show the scan's duration, its size on the phone, whether ARKit poses are included, and whether a floor-plan room is included.

#### Scenario: ARKit scan with a floor plan
- **WHEN** the owner reviews an ARKit scan recorded with the floor plan on
- **THEN** it says poses and a floor-plan room will be sent

#### Scenario: Plain video
- **WHEN** the owner reviews a Camera-source scan
- **THEN** it says there are no ARKit poses

#### Scenario: Recording missing
- **WHEN** the scan's recording file is missing
- **THEN** Send is unavailable and the owner can only delete the scan

### Requirement: Send only on an explicit action
The app SHALL upload the scan and ask the service to start processing only when the owner taps Send; a failed process request SHALL be retryable without uploading the files again.

#### Scenario: Send
- **WHEN** the owner taps Send
- **THEN** the app uploads the recording, poses and room, then asks the service to start the job

#### Scenario: Process request fails
- **WHEN** the upload finishes but the process request fails
- **THEN** the scan shows as uploaded but not started, with Retry, and Retry does not upload the files again

### Requirement: No GPU work from an upload alone
The service SHALL start a processing job only when the scan's owner makes an authenticated process request for a scan whose video exists; an object created in storage SHALL NOT start a job, and a repeated process request SHALL NOT start a second job.

#### Scenario: Upload without process
- **WHEN** a scan's video is uploaded and no process request is made
- **THEN** no Batch job is submitted and the scan is reported as uploaded, not queued

#### Scenario: Process
- **WHEN** the owner requests processing for a scan whose video exists
- **THEN** exactly one Batch job is submitted and the scan is reported as queued

#### Scenario: Repeat process
- **WHEN** the owner or the app repeats the process request for a scan already queued or processing
- **THEN** no second job is submitted and the same job is reported

#### Scenario: Nothing to process
- **WHEN** the owner requests processing for a scan with no video in storage
- **THEN** the service refuses and starts no job

#### Scenario: Another user
- **WHEN** a signed-in user requests processing for a scan they do not own
- **THEN** the service reports it as not found

### Requirement: Cancel a job
The owner SHALL be able to cancel a scan's queued or running job; cancelling SHALL stop further work, SHALL report the scan as cancelled, and SHALL NOT delete the uploaded input.

#### Scenario: Cancel while queued
- **WHEN** the owner cancels a scan waiting for a GPU
- **THEN** no GPU time is spent on it and it is reported as cancelled

#### Scenario: Cancel while running
- **WHEN** the owner cancels a running job
- **THEN** the job stops at its next stage, the scan is reported as cancelled, and the time already used is not hidden

#### Scenario: Job already finished
- **WHEN** the owner cancels a scan whose job has already finished
- **THEN** the scan keeps its finished state and nothing is cancelled

### Requirement: Delete an uploaded scan
The owner SHALL be able to delete a cancelled, uploaded, finished or failed scan's uploaded files and cloud record, and deletion SHALL be refused while a job is queued or running.

#### Scenario: Delete after cancel
- **WHEN** the owner deletes a cancelled scan
- **THEN** its objects under `scans/<id>/`, its cached dataset under `work/<id>/` and its cloud record are removed

#### Scenario: Delete while running
- **WHEN** the owner asks to delete a scan whose job is queued or running
- **THEN** the service refuses and the app offers cancel first

#### Scenario: Another user
- **WHEN** a signed-in user asks to delete a scan they do not own
- **THEN** the service reports it as not found

### Requirement: Estimate render time honestly
Before sending, Review SHALL show a range for how long rendering usually takes and how long starting usually takes, based on recorded comparable jobs, and SHALL NOT present it as a promise. The estimate SHALL be omitted when there is no basis for it.

#### Scenario: Estimate
- **WHEN** the owner opens Review for a scan ready to send
- **THEN** it shows a range such as "usually 8-35 min, plus about 5 min to start", with the number of scans it is based on

#### Scenario: No basis
- **WHEN** no comparable jobs have been recorded
- **THEN** Review shows no estimate rather than a guess

#### Scenario: Cost
- **WHEN** per-job costs have been measured
- **THEN** Review also shows a cost range, labelled as an estimate

### Requirement: Record what estimates need
Each processing job SHALL record its per-stage timings and the inputs that affect them: video duration and resolution, frame sampling and frames used, whether ARKit poses were used, training iterations, floor plan, instance type and image version.

#### Scenario: Finished job
- **WHEN** a job finishes
- **THEN** its summary holds the seconds for each stage and the inputs above, and the scan record holds the total and queue time

### Requirement: Mark unsent scans in the list
The scan list SHALL show scans waiting to be sent distinctly from scans in the cloud, with a count of how many are waiting.

#### Scenario: Unsent scan
- **WHEN** a scan is ready to send
- **THEN** its card says so and the list's summary counts it

### Requirement: Automatic sending is opt-in
If the app offers automatic sending, it SHALL be off by default, SHALL be clearly labelled, and SHALL still show the scan in Review while it sends.

#### Scenario: Default
- **WHEN** the setting has never been changed
- **THEN** new scans wait for Send
