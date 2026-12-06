# scan-cloud-status Specification

## Purpose

Let the user see where each scan is in cloud processing, how long each part took, and open the finished splat, without needing to understand the infrastructure.

## Requirements

### Requirement: Track a scan's cloud state
The app SHALL keep a cloud state for each scan, separate from its recording status, and keep it across app restarts.

#### Scenario: State survives restart
- **WHEN** the app restarts while a scan is waiting or processing
- **THEN** the scan still shows its last known cloud state until it is refreshed

### Requirement: Refresh status while processing
The app SHALL poll the scan service for a scan's status while it is waiting for or running in the cloud, and SHALL stop polling when it finishes.

#### Scenario: Job advances
- **WHEN** the cloud job moves to a new stage while the review screen is open
- **THEN** the screen shows the new stage within seconds

#### Scenario: Finished scan opened later
- **WHEN** the user opens a finished or failed scan
- **THEN** the app fetches its stage history once

### Requirement: Show a stage timeline with timings
The review screen SHALL list the processing stages with a marker for done, running, pending or failed, and the time each took, ticking live for the running stage.

#### Scenario: Waiting for a machine
- **WHEN** the upload has finished but the job has not started
- **THEN** the first row shows the time spent waiting, counting up

#### Scenario: Total time
- **WHEN** timings are available
- **THEN** the screen shows the total time since the upload finished, ending at the job's end for finished scans

### Requirement: Explain the status honestly
The app SHALL describe the waiting state as waiting to start and SHALL NOT claim detail the service has not reported.

#### Scenario: No status yet
- **WHEN** the video has uploaded but no stage has been reported
- **THEN** the app shows it as waiting for a GPU, not as processing

### Requirement: Open the finished splat
When a scan is ready, the app SHALL offer the splat for viewing and download using a time-limited link.

#### Scenario: Ready scan
- **WHEN** a scan's status is ready
- **THEN** the review screen offers to view and download the splat

#### Scenario: Link expired
- **WHEN** the user opens a ready scan after its link has expired
- **THEN** the app fetches a fresh link

### Requirement: Summarize scans in the list
The scan list SHALL show each scan as one tappable card with its name, date, duration and a single status chip that reports recording problems before cloud state, and a count summary above the list.

#### Scenario: Interrupted recording
- **WHEN** a scan's recording was interrupted
- **THEN** its card shows an interrupted chip regardless of any cloud state

#### Scenario: Default name
- **WHEN** a scan still has its default name
- **THEN** the card shows a short title and the readable date beneath it instead of repeating the date

#### Scenario: Unavailable recording
- **WHEN** a completed scan's recording file is missing
- **THEN** its card is dimmed and cannot be opened

### Requirement: Offer a draft while the splat refines
While a scan is processing and a draft exists, the app SHALL offer to view the draft, labelled as still refining, and SHALL replace it with the final splat when ready.

#### Scenario: Draft available
- **WHEN** the status reports a draft during training
- **THEN** the review screen offers a draft view and the scan list notes that a draft is ready

#### Scenario: Final splat ready
- **WHEN** the scan becomes ready
- **THEN** the draft action is replaced by the final splat's view and download actions
