# Proposal

## Why

Splat Studio's cloud service is protected by one shared key baked into the app, and a scan only exists on the device that recorded it. Signing in on the simulator and on the iPhone shows two unrelated libraries, and anyone holding the key can start GPU jobs. Accounts fix both: every scan belongs to a person, and the same sign-in on any device shows the same scans, with the finished splat viewable and savable from each. This builds on `cloud-splat-pipeline` and the in-app viewer.

## What Changes

- The app requires sign-in. The first version offers Google sign-in through the system's secure browser session; the account system is chosen so Sign in with Apple can be added later without changing the app's API calls.
- Sign-in is invite-only: only accounts on an allowlist can enter. Everyone else is turned away before an account exists, so strangers cannot start GPU jobs.
- The session is kept in the device's Keychain and renewed silently. Signing out clears it.
- The shared API key is removed. Every scan-service request carries the signed-in user's token.
- Each scan records its owner. The service lists a user's scans, so a second device shows scans it never recorded. Only the owner can read a scan, get links for it, or rename it.
- A scan recorded on another device appears in the list as a cloud scan: its status, room size and splat are available, its recording is not.
- Renames sync across devices.
- The viewer can save the splat to the device as a `.ply` file through the system share sheet (Files, AirDrop).
- The job reports each scan's progress and results into a scan table, which also starts the run-record database: state, stage, quality figures and room size per scan.
- Scans uploaded before accounts existed are claimed by the first account that asks, once, with a script.
- **BREAKING**: apps built before this change stop working against the service once the shared key is removed.

## Capabilities

### New Capabilities
- `user-auth`: sign-in, invite-only access, session storage and renewal, and sign-out.
- `scan-library`: scan ownership, the per-user cloud list shown on any signed-in device, renaming across devices, and saving a splat to the device.

### Modified Capabilities
- `scan-upload`: upload links and every scan-service request are tied to the signed-in user instead of a shared key, and an upload registers the scan's owner and name.

## Impact

- App (`SplatStudio/`): sign-in screen and auth gate, authenticated API client, a native auth module (secure browser session, token exchange, Keychain), library merge of local and cloud scans, a Save action in the viewer, config script changes.
- Backend (`splat/`): Terraform for the user pool, sign-in domain, Google provider, app client, pre-sign-up check, scan table and API authorizer; the API Lambda gains ownership, list and rename; the job writes progress into the table.
- Manual prerequisites you own: a Google Cloud OAuth client, and the list of invited email addresses.
- Cost: sign-in and the table are effectively free at this scale (Cognito's free tier, DynamoDB on-demand).
- Out of scope: Sign in with Apple, scan deletion, sharing a scan with another user, per-user quotas, in-app sign-up with passwords, push notifications.
