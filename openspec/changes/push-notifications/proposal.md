# Proposal

## Status

PLANNED (owner, 2026-12-08). Decided: the app moves to the utmost-solutions Apple team with a new bundle ID and Push Notifications, and the push backend lives in the owner's personal AWS account (`000000000000`), not utmost-solutions' and not the development account. Nothing is built. Where the notifier sits while the rest of Splat Studio is still in development is open (design.md).

## Why

Today the owner starts a scan, puts the phone down, and later checks the scans list to see whether the job finished. A scan takes a while, and looking is the only way to know. A notification at the moment the job succeeds or fails is the natural end of the flow: record, walk away, get told when the splat is ready.

It also gives the company Apple team a concrete first use. Push Notifications needs a paid Apple Developer Program team; the free Personal Team used so far cannot enable it. A colleague has allowed the app to be deployed under their company's team, utmost-solutions.

## What Changes

- **Server-side event to the phone.** A Batch job's final state (`SUCCEEDED` or `FAILED`) becomes an EventBridge event. A small notifier Lambda turns it into an APNs notification for the scan's owner.
- **The app registers for push.** After the first scan, not at launch, the app explains why it is asking, asks for permission, registers for remote notifications, and sends the APNs device token and its environment (sandbox or production) to a new authenticated API route tied to the Cognito user. Multiple devices per owner; the token is refreshed and removed on sign-out and on APNs `410 Unregistered`.
- **Tokens have a home.** A new DynamoDB table keyed by owner holds a row per device, with the token, environment and last seen time.
- **The APNs key stays in one place.** The `.p8` auth key (token-based auth, Key ID and Team ID) lives in Secrets Manager in the owner's personal account. The notifier reads it at runtime. It is never in the repo, never in Terraform state, never printed.
- **The app gets a new identity.** A new bundle ID under utmost-solutions with Push Notifications enabled. Signing moves to that team. The owner makes the Xcode signing edit; this change only records it. Side benefit: profiles stop expiring weekly, and TestFlight becomes possible.
- **A notification that leads somewhere.** It names the scan and says ready or failed with a short reason; tapping it opens that scan in the app.

Out of scope: app code, infrastructure code, and any AWS or Apple action. This change is the proposal and design only. Android push, and notifications for events other than finished or failed, are not part of the first version (candidates are listed as open questions).

## Capabilities

### New Capabilities
- `push-notifications`: the server tells the owner's iPhone when a scan finishes or fails, and tapping the notification opens that scan.

## Impact

- Apple: new App ID and bundle ID, Push Notifications capability, APNs auth key, new provisioning profiles, Xcode signing team. The Google OAuth client and Cognito callback may need new values.
- AWS: Secrets Manager secret, devices table, notifier Lambda and its IAM role, EventBridge rule, API routes and DynamoDB permissions in `splat/infra/api.tf`; possibly cross-account event forwarding from development until the stack moves.
- API: `POST /devices` and `DELETE /devices/{token}` in `splat/api/handler.py`.
- App: a native notification module, registration after sign-in, token upload, tap routing, sign-out cleanup.
- Ops: one more Lambda and table to watch. APNs errors show in its logs, not in a scan's status.
