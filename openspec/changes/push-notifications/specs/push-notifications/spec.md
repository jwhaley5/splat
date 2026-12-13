# Spec Delta (draft)

## ADDED Requirements

### Requirement: Ask for notification permission after a scan
The app SHALL ask for notification permission only after the owner has started a scan, not at launch, and SHALL leave the scan flow unchanged when permission is denied.

#### Scenario: First scan uploaded
- **WHEN** the owner uploads their first scan and has not been asked for notification permission
- **THEN** the app explains that it can tell them when the scan is ready and shows the system prompt
- **AND** if they allow it, the app registers for remote notifications and sends its token to the service

#### Scenario: Permission denied
- **WHEN** the owner denies the prompt
- **THEN** the scan flow continues unchanged and no token is registered
- **AND** the app does not ask again on every launch

### Requirement: Device tokens belong to the signed-in user
The service SHALL accept a device token only from an authenticated user, SHALL store it for that user's Cognito subject, and SHALL allow more than one device per user.

#### Scenario: A second device
- **WHEN** the owner signs in on a second iPhone and allows notifications
- **THEN** both devices have a token for the same user and both can receive notifications

#### Scenario: Token refresh
- **WHEN** APNs issues a new token for a device
- **THEN** the app replaces the stored token for that device instead of adding a second row

### Requirement: Remove a device token
The service SHALL remove a token when the owner signs out on that device and when APNs reports the token as unregistered, and SHALL not send to a removed token.

#### Scenario: Sign out
- **WHEN** the owner signs out on a device
- **THEN** that device's token is removed and later scan notifications do not reach it

#### Scenario: Uninstalled app
- **WHEN** APNs answers 410 Unregistered for a token
- **THEN** the service deletes that token and continues with the user's other devices

### Requirement: Notify when a scan finishes or fails
The system SHALL send one APNs notification to the scan's owner when the scan's Batch job reaches SUCCEEDED or FAILED, naming the scan and saying whether it is ready or failed.

#### Scenario: Job succeeds
- **WHEN** the pipeline job for a scan succeeds
- **THEN** the owner's registered devices receive a notification that the scan is ready
- **AND** the notification carries the scan's id

#### Scenario: Job fails
- **WHEN** the pipeline job for a scan fails
- **THEN** the owner's devices receive a notification that the scan failed, with a short reason
- **AND** the scan's failed status remains available in the app

#### Scenario: Notification fails
- **WHEN** APNs returns an error, or the notifier cannot read its secret
- **THEN** the failure is logged and the scan's own result and status are unchanged

### Requirement: Tapping the notification opens the scan
The app SHALL open the scan named in the notification when the owner taps it, including when the app was not running.

#### Scenario: Ready scan
- **WHEN** the owner taps a notification that the scan is ready
- **THEN** the app opens that scan's splat

#### Scenario: Failed scan
- **WHEN** the owner taps a notification that the scan failed
- **THEN** the app opens that scan and shows its error

#### Scenario: Scan no longer exists
- **WHEN** the scan named in the notification cannot be found
- **THEN** the app opens the scans list and says the scan is not available

### Requirement: Push credentials stay out of the repository
The environment-specific APNs auth keys SHALL be stored in Secrets Manager in the Utmost Solutions AWS account and read by the notifier at runtime; they SHALL never be committed, put in Terraform state, or logged.

#### Scenario: Notifier starts
- **WHEN** the notifier runs, including its first run after a deploy
- **THEN** it reads the key from Secrets Manager and does not print it

#### Scenario: Secret missing
- **WHEN** the secret is absent or unreadable
- **THEN** the notifier logs the problem without the secret material and sends no notification

### Requirement: One bundle ID for push
The app SHALL be signed under the utmost-solutions team with a bundle ID that has Push Notifications enabled, and the notifier SHALL use that bundle ID as the APNs topic.

#### Scenario: Development-provisioned build on the phone
- **WHEN** a development-provisioned build runs on the owner's iPhone
- **THEN** notifications arrive through the APNs sandbox

#### Scenario: TestFlight build
- **WHEN** a TestFlight build is installed
- **THEN** notifications arrive through production APNs
- **AND** the device's stored environment decides which APNs host the notifier uses
