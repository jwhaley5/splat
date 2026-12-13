# Design (draft, to discuss)

## Context

The pieces this builds on, as they are today:

- `POST /scans/{id}/upload` on the API Lambda (`splat-studio-api`, Python 3.12, `splat/api/handler.py`) returns S3 links. The app uploads `input/scan.mov`. The S3 Object Created event goes to the EventBridge rule `splat-studio-scan-uploaded`, which submits a job to the Batch queue `splat-studio-pipeline` (`splat/infra/trigger.tf`).
- The job writes `scans/<id>/status.json` and updates the `splat-studio-scans` table: `scanId` hash key, `ownerSub`, `name`, `state`, `stage`, `message`, `by-owner` index (`splat/infra/scans.tf`, `splat/pipeline/src/splat_pipeline/status.py`).
- The app signs in through Cognito with the `app-auth` native module (hosted UI, custom scheme `splatstudio://auth/callback`, session in the Keychain) and calls the API with `Authorization: Bearer`. API Gateway's JWT authorizer passes the user's `sub` as the owner, which `owner_of()` in the handler reads.
- The scans list and status are polled by the app (`GET /scans`, `GET /scans/{id}`); there is no server-initiated message to the phone today.
- All of Splat Studio today runs in the development account (`000000000000`, `us-east-1`). That dev account is due to be deleted about three months after 2026-12-06.
- The old app uses `com.example.splatstudio`. The owner registered `com.utmostsolutions.splatstudio` under the Utmost Solutions Apple team.

## Decisions

- **Apple team.** The app moves to the company team, utmost-solutions, with bundle ID `com.utmostsolutions.splatstudio`. Use separate topic-specific sandbox and production APNs authentication keys (`.p8`), each with its own Key ID and the team ID.
- **AWS account.** Move the pipeline and push backend to Utmost Solutions account `000000000000` in `us-east-1`, superseding the earlier personal-account choice.
- **First events.** Notify when a scan's job finishes or fails. Other events are for later.

## Migration and notifier location

Move the pipeline and notifier together into Utmost Solutions; retain the development stack and data until migration verification and an explicitly reviewed cutover. Inventory the source, create an isolated Terraform backend and stack in the destination, rebuild the container image, and configure the new Cognito domain in Google OAuth. Map each old Cognito owner to its verified new identity before copying scan records. Copy and verify all historical source bucket data, including scan, build and working files, and table records, with the destination upload trigger disabled so copied videos cannot start jobs. Recheck for new writes at cutover and validate sign-in, scan access and a new job before switching clients. Do not delete the source as part of this change.

On 2026-12-13 the destination's G/VT Spot vCPU quota was zero. A request for 32 vCPUs was submitted and opened a support case; approval and actual capacity must be verified before a real GPU-job test. The owner chose to copy all historical bucket data, including working files.

### Migration checkpoint (2026-12-13)

- The destination Terraform state and scan buckets, API, Cognito pool, image repository and Batch environment are deployed in Utmost Solutions. The destination scan-upload rule is disabled; the development stack remains active.
- The initial copy contained 138 objects and 9,881,661,096 bytes. Keys and sizes matched, single-part ETags matched, and the 35 multipart source objects passed full-object checksum comparisons. The temporary cross-account write grant was removed. Reconcile the source again immediately before cutover because it remains writable.
- The owner added the Utmost Solutions Cognito redirect URI to the Google OAuth client. The source and destination Google identities matched, and all 15 scan records were copied with their new owner sub; all fields and the by-owner index were verified. A subsequent real sign-in returned all 15 scans through the destination API and verified refresh and revocation. A separate direct Lambda check produced a working signed download for a migrated splat; the first byte returned HTTP 206 from S3.
- CodeBuild successfully built and pushed the base and `latest` job images from the historical `build/pipeline.zip` copied from development. The job-image import test passed. This is the archived source, not a claim that uncommitted local pipeline changes were deployed.
- Both new buckets have versioning, encryption, HTTPS-only policies and configured CloudWatch access-log deliveries. The log groups had not yet received events when checked; delivery must be verified later rather than inferred from configuration.
- The 32-vCPU Spot request has status `CASE_OPENED` and the applied quota remains 0. The owner will not upload new scans until AWS approves the quota. Local app and web configs now point to Utmost Solutions for sign-in and browsing; the prior configs were backed up. App typecheck, web tests and the web build pass, but phone and browser UI validation remain. Keep the destination upload rule disabled until quota approval and final reconciliation, and do not upload while it is disabled because those events will not be replayed automatically.
- Terraform state for the destination stack uses the isolated backend. The bootstrap module's own local state is `splat/infra/utmost-backend/terraform.tfstate`; retain a secure backup because it is git-ignored and needed to manage the bootstrap resources.

## 1. Flow: permission, registration, tokens

**Ask after the first scan, not at launch.** At launch the owner has no reason to care, and iOS shows the system prompt once; a "no" is effectively permanent until Settings. After the first upload the owner has just started a job and the ask is obvious: "Tell me when your scan is ready?". Show a one-line explanation, then the system prompt. If denied, nothing else changes; the app can offer a link to Settings later. The ask belongs on Review when the upload finishes (or on the scans list if the upload ran from there).

**Register, then send the token to the API.** On grant, the app calls `registerForRemoteNotifications()` and receives the token in `application(_:didRegisterForRemoteNotificationsWithDeviceToken:)`. It sends `{deviceId, token, environment, deviceName, appVersion}` to `POST /devices` as the signed-in user:

- `deviceId` is a stable id per install (a UUID kept in the Keychain), so a token refresh updates the same row instead of adding another.
- `token` encodes the complete APNs token as hexadecimal; token length is not fixed.
- `environment` is `sandbox` or `production`, configured to match the signed `aps-environment` entitlement and verified on the built artifact; `DEBUG` alone is not authoritative. The two use different APNs hosts.
- The route takes the owner from the JWT `sub`, never from the body, and validates a nonempty, well-formed hexadecimal token without assuming a fixed length.

The app sends again on every launch while permission is granted, and whenever APNs issues a new token. It is an upsert, so this is cheap and repairs a row lost by a failed request.

**Multiple devices.** The table is keyed by `ownerSub` with `deviceId` as the sort key: one row per install, many rows per user. A cap (for example ten) keeps one account from growing without bound; the oldest `lastSeen` can be dropped.

**Removal.** On sign-out the app calls `DELETE /devices/{deviceId}` before it clears the session. Offline failure can leave a stale row and cause notifications to reach a signed-out device; the privacy behavior must be resolved before implementation. APNs `410 Unregistered` from a send removes the row on the server. A periodic cleanup of rows not seen for a long time can come later.

**Why a separate table, not an attribute on the scan.** A device belongs to a user, not a scan, and a user can sign in on several devices. The existing `by-owner` index on scans is the right shape but the wrong lifetime.

## 2. Trigger: EventBridge to a notifier

AWS Batch publishes `Batch Job State Change` events to the default event bus in the account and region where the job runs. A rule matches the pipeline queue and the two final states:

```
source:      aws.batch
detail-type: Batch Job State Change
detail:
  jobQueue: <arn:aws:batch:us-east-1:...:job-queue/splat-studio-pipeline>
  status:   [SUCCEEDED, FAILED]
```

The notifier does four things:

1. Derive the scan id. The submitted job carries the job definition parameters (`bucket`, `key`), where `key` is `scans/<id>/input/scan.mov`. Confirm the captured event includes `parameters`; if it does not, set the Batch job name to the scan id in the trigger, or add a tag at submit. Verify with one real event before building the parser.
2. Read the scan row for `ownerSub` and `name`. Do not parse the owner out of the S3 key.
3. Query the devices table for that owner, with a reasonable page limit.
4. Mint an APNs JWT (ES256, `kid` from the Key ID, `iss` the Team ID, `iat` now; cache it for well under an hour) and POST to `https://api.push.apple.com/3/device/<token>` in production or `https://api.sandbox.push.apple.com/3/device/<token>` in sandbox, over HTTP/2, in parallel, with a short timeout.

**Why not let the job send the push.** The job has no device list and no APNs key, and a GPU instance does not need Apple egress. Keeping push outside the pipeline also means an APNs failure can never fail a scan.

**Direct APNs or SNS mobile push.** SNS would mean a platform application with the same token-based APNs key, one platform endpoint per device, endpoint ARNs stored in the table, and a `Publish` per notification. It brings HTTP/2, retries and invalid-token reporting for free, but hides the APNs response behind a second service and still leaves endpoint cleanup to us. Direct APNs keeps the device table authoritative, gives the exact response per token (`410` and `400 BadDeviceToken` are actionable), and allows headers such as `apns-collapse-id`. Recommendation: direct APNs from a small Node.js 20 Lambda, which has `http2` and `crypto` in its standard library and needs no dependency layer. If retry and feedback handling grow, SNS is the fallback.

**Failures and duplicates.** EventBridge delivers at least once, and Batch retries a job attempt on host failures; only the job's terminal state should notify. If intermediate attempts also produce `FAILED` events, filter on the job's final status before sending. A duplicate notification is acceptable for a first version; an `apns-collapse-id` per scan and state makes a repeat replace the earlier banner instead of stacking. Notifier errors go to a dead-letter queue and are logged; the scan's status is untouched.

## 3. Secret handling

- Secrets Manager in Utmost Solutions stores separate sandbox and production credentials, each with its key ID and private key; the notifier selects the credential matching the device's environment. Team ID and bundle ID are configuration, not secrets.
- The owner creates the secret value by hand (console or CLI). Terraform creates the secret container only, not a version with the material, so the `.p8` never lands in Terraform state, the repo, a plan, or a CI log. The `.p8` is downloaded from Apple once and kept in a password manager.
- The notifier's role gets `secretsmanager:GetSecretValue` on that ARN only (and KMS decrypt if a customer key is used). It reads at cold start, caches in memory, never logs the body, and fails with a short message if the secret is missing or unreadable.
- Rotation: create a new APNs key in the Apple developer portal, put it in the secret, and the next cold start uses it. Revoke the old key once a send succeeds.

## 4. What it says, and what a tap does

**Success.** Title: the scan's name, or "Scan ready" when it has none. Body: "Your splat is ready." Keep it one line; the app has the detail.

**Failure.** Title: the scan's name. Body: "Processing failed" plus a short stage or reason when one is known ("Processing failed while aligning"). The job's `status.json` already holds `state: failed`, `stage` and `message`; the app shows the full text. Do not put a raw exception or a long `statusReason` on the lock screen.

**Payload.**

```json
{
  "aps": {
    "alert": { "title": "Bedroom", "body": "Your splat is ready." },
    "sound": "default",
    "thread-id": "1000000000000-945c2282"
  },
  "scanId": "1000000000000-945c2282",
  "state": "ready"
}
```

Headers: `apns-topic` the new bundle ID, `apns-push-type: alert`, `apns-priority: 10`, and an optional `apns-collapse-id` of `<scanId>-<state>`. Keep the whole payload well under APNs' 4 KB limit.

**Tap.** The app receives the notification response with `userInfo`, reads `scanId` and `state`, and opens that scan: the Viewer for a ready scan, the scan's page with its error for a failed one. Because the app can be launched by the tap, the scan id is held until navigation is ready (a pending route), not dropped. If the scan no longer exists, show the scans list with a short message. No custom URL scheme is needed for this; the payload is enough and works on a cold start.

**Which events.** First version: terminal `SUCCEEDED` and `FAILED` only. Candidates for later, all open: upload received or queued, a long wait for Spot capacity (`UnfulfillableCapacity`), the first draft splat ready, a cost over a threshold, floor plan ready. More events mean more noise; one per scan per terminal state is a good start.

## 5. Moving to the new team and bundle ID

The move is the owner's, with the colleague's help. What changes and what breaks:

- **Bundle ID and App ID.** The owner registered `com.utmostsolutions.splatstudio` under utmost-solutions. The old `com.example.splatstudio` and the old app stay on the phone until replaced; the two are separate installs.
- **Xcode.** Signing team changes from the Personal Team to utmost-solutions, the bundle identifier changes, and the Push Notifications capability adds `aps-environment` to the entitlements. The owner edits the project and signing settings; no `project.pbxproj` change belongs to this change. Profiles stop expiring weekly.
- **Google sign-in.** Cognito federates Google with the web OAuth client from `.secrets/google-oauth-client.json`; that client is server-side and does not depend on the iOS bundle ID. If the app also has an iOS OAuth client tied to the old bundle ID, create one for the new bundle ID. Cognito's callback and logout URLs use the custom scheme `splatstudio://auth/callback`, not the bundle ID; keep the scheme and update `app_callback_urls` only if it changes. Which of these actually needs a new value should be confirmed before editing, not assumed.
- **Keychain.** The `app-auth` session lives in the Keychain, which is scoped by team and bundle ID. After the move the app starts signed out, and the owner signs in once. This is expected, not a bug.
- **APNs.** A device token belongs to one bundle ID and one environment. Tokens from the old app are useless for the new one, so the devices table starts empty. The notifier uses the new bundle ID as `apns-topic`.
- **Builds.** Development provisioning uses the APNs sandbox; TestFlight and App Store builds use production. Verify the signed entitlement rather than inferring it solely from Debug or Release. Store the environment with every token and pick the host and key from it.

## 6. Risks and test plan

**Risks and unknowns.**

- Creating the APNs key needs an Account Holder or Admin. The colleague may have to create and hand over the `.p8`; a lost or revoked key stops push until it is replaced.
- Sandbox versus production is the most likely first failure. It is why the token's environment is stored, not inferred at send time.
- Permission denied is sticky. The ask has to be worth it and must not block the scan flow.
- Supported simulator and host combinations can receive sandbox pushes; physical iPhone tests remain required.
- Migration must preserve ownership and avoid triggering jobs on copied videos; quota approval and Spot availability are not guaranteed.
- Duplicate notifications can come from at-least-once delivery or job retries. Collapse id and a terminal-state filter reduce them.
- A failure reason can be empty or too technical for a lock screen; use a fixed line and leave detail in the app.
- A token is only known to be dead when APNs is asked. Rows for uninstalled apps linger until a send returns `410`; a last-seen cleanup can come later.
- Scan names appear on the lock screen. These are the owner's own scans, but it is worth deciding whether that is acceptable for shared devices.
- Cost is negligible: a Lambda invocation per finished job, free APNs, and a small on-demand table.

**Test plan.**

1. API tests: register and remove a token; a user cannot see or delete another user's row; malformed token and environment rejected; a second register for the same device updates the row.
2. Notifier tests: sample Batch events (success, failure, another queue, a retry) parsed to the right scan; payload and text; JWT structure with a fake clock; `200`, `400`, `410`, `403` and `5xx` responses against a fake APNs (no network).
3. App tests: token and environment formatting, pending-tap navigation, sign-out removal call.
4. `terraform validate` and `plan` only; the owner applies. Confirm the rule matches only the pipeline queue and the two statuses.
5. Debug build on the owner's iPhone: grant permission after the first scan, confirm a row in the devices table, send a notification by invoking the notifier with a sample event, confirm it arrives and the tap opens the scan.
6. A real scan end to end: success notification after the job, tap opens the ready splat.
7. A real failure (a short or corrupt video, or a job stopped on purpose): failure text, tap opens the failed scan, the scan's own status is unchanged.
8. Two devices: both receive; sign out one and it stops; sign in again and it returns.
9. Simulate `410` with a bogus token and confirm the row is removed; simulate `403` with the wrong key and confirm it is logged, not retried in a loop.
10. Once a TestFlight build exists, repeat 6 and 7 with production APNs.

## Open Questions

- When should cutover occur?
- How should offline sign-out prevent or limit stale notifications?
- Whether to keep the `splatstudio://` URL scheme.
- Does Google sign-in need a new iOS OAuth client, or only Cognito callback values? Confirm before changing anything.
- Ask for permission after the first upload, or after the first job finishes? The former is earlier and simpler; the latter has a ready result to point at.
- Which later events are worth a notification: queued, long Spot wait, draft ready, cost threshold, floor plan.
- Should a failure notification include the job's raw reason, or always a fixed line with details only in the app?
- Who is on the TestFlight list, and does the colleague want the app under their team distributed beyond the owner?
- Token retention: how long to keep rows not seen, and whether ten devices per user is the right cap.
