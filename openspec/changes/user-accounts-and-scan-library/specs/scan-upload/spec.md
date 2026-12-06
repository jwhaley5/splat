# Spec Delta

## MODIFIED Requirements

### Requirement: Use time-limited upload links
The app SHALL obtain upload links from the scan service as the signed-in user and SHALL NOT embed or request long-lived cloud storage credentials or a shared service key.

#### Scenario: Request upload links
- **WHEN** the app starts an upload
- **THEN** it asks the scan service, with the user's session credential, for links that expire after a fixed time, tells it the scan's name, date and duration so the scan is recorded as the user's, and sends the files directly to storage using the links

#### Scenario: Unauthorized request
- **WHEN** a request to the scan service has no valid session credential
- **THEN** the service rejects it and issues no links

#### Scenario: Expired credential
- **WHEN** the credential has expired but the session is still valid
- **THEN** the app renews it and the upload continues without the user noticing
