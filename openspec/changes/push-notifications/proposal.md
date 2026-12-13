# Proposal

## Status

IN PROGRESS. The app uses the utmost-solutions Apple team and bundle ID `com.utmostsolutions.splatstudio`. The owner chose to move the pipeline and push backend to the Utmost Solutions AWS account (`000000000000`, `us-east-1`), superseding the earlier personal-account decision. The source stack remains in development until a verified migration and cutover.

## Why

Today the owner starts a scan, puts the phone down, and later checks the scans list to see whether the job finished. A scan takes a while, and looking is the only way to know. A notification at the moment the job succeeds or fails is the natural end of the flow: record, walk away, get told when the splat is ready.

It also gives the company Apple team a concrete first use. Push Notifications needs a paid Apple Developer Program team; the free Personal Team used so far cannot enable it. A colleague has allowed the app to be deployed under their company's team, utmost-solutions.

## What Changes

- **Server-side event to the phone.** A Batch job's final state (`SUCCEEDED` or `FAILED`) becomes an EventBridge event. A small notifier Lambda turns it into an APNs notification for the scan's owner.
- **The app registers for push.** After the first scan, not at launch, the app explains why it is asking, asks for permission, registers for remote notifications, and sends the APNs device token and its environment (sandbox or production) to a new authenticated API route tied to the Cognito user. Multiple devices per owner; the token is refreshed and removed on sign-out and on APNs `410 Unregistered`.
- **Tokens have a home.** A new DynamoDB table keyed by owner holds a row per device, with the token, environment and last seen time.
- **APNs keys stay private.** Separate sandbox and production `.p8` auth keys live in Secrets Manager in the Utmost Solutions AWS account. The notifier reads the right key at runtime. Key material is never committed, put in Terraform state, or logged.
- **The app gets a new identity.** A new bundle ID under utmost-solutions with Push Notifications enabled. Signing moves to that team. The owner makes the Xcode signing edit; this change only records it. Side benefit: profiles stop expiring weekly, and TestFlight becomes possible.
- **A notification that leads somewhere.** It names the scan and says ready or failed with a short reason; tapping it opens that scan in the app.

In scope: implementing the app and infrastructure, and migrating the pipeline to Utmost Solutions with a reviewed cutover. Android push and notifications for events other than finished or failed are not part of the first version.

## Capabilities

### New Capabilities
- `push-notifications`: the server tells the owner's iPhone when a scan finishes or fails, and tapping the notification opens that scan.

## Impact

- Apple: new App ID and bundle ID, Push Notifications capability, sandbox and production APNs auth keys, new provisioning profiles, Xcode signing team. The Google OAuth client and Cognito callback may need new values.
- AWS: migrate the stack and scan ownership from development to Utmost Solutions; then add the devices table, notifier, secrets, EventBridge rule and API permissions there.
- API: `POST /devices` and `DELETE /devices/{deviceId}` in `splat/api/handler.py`.
- App: a native notification module, registration after sign-in, token upload, tap routing, sign-out cleanup.
- Ops: one more Lambda and table to watch. APNs errors show in its logs, not in a scan's status.
