# Tasks

IN PROGRESS. The owner selected Utmost Solutions as the AWS destination. The source stays intact until migration and cutover are verified.

## 1. Apple team and app identity (owner, with the colleague)

- [x] 1.1 Colleague adds the owner to the utmost-solutions team with a role that can see certificates, identifiers and keys; agree the new bundle ID (proposed `com.utmostsolutions.splatstudio`).
- [x] 1.2 Register the new bundle ID / App ID with the Push Notifications capability.
- [x] 1.3 Create separate sandbox and production topic-specific APNs keys (`.p8`), record their Key IDs and Team ID, and retain them securely.
- [x] 1.4 Create a new iOS OAuth client in Google Cloud if the app uses one tied to the old bundle ID; otherwise confirm that only Cognito's callback values are involved.
- [ ] 1.5 Owner: change the signing team and bundle identifier in Xcode, add the Push Notifications capability, and check the `aps-environment` entitlement. Profiles should stop expiring weekly.
- [ ] 1.6 Install the new build beside the old app, sign in, and confirm the Keychain starts fresh and sign-in still works.

## 2. AWS account and infrastructure

- [x] 2.0 Submit a 32-vCPU G/VT Spot quota increase request for Utmost Solutions in `us-east-1`.
- [x] 2.1 Plan the migration to Utmost Solutions, including all historical bucket data and working files, verified owner mapping, a disabled destination upload trigger during copying, and a reviewed cutover.
- [x] 2.2 Add the Utmost Solutions account (`000000000000`) as an environment: backend config, `utmost-solutions.tfvars`, region `us-east-1`, prefix unchanged. Keep account ids and ARNs in variables.
- [ ] 2.3 Devices table: `<prefix>-push-devices`, hash `ownerSub`, range `deviceId`, on-demand, point-in-time recovery, encryption at rest. No TTL in the first version.
- [ ] 2.4 Create secret containers for sandbox and production APNs credentials without private key material in Terraform state; provide their ARNs to the notifier.
- [ ] 2.5 Notifier Lambda: Node.js 20, one file, `http2` and `crypto`, 15 s timeout, small reserved concurrency, log group with 14-day retention. No APNs dependency layer.
- [ ] 2.6 Notifier IAM: read the two environment-specific secrets, read the scans table, query/delete the devices table, write its logs. No wildcard resources.
- [ ] 2.7 EventBridge rule for `aws.batch` / `Batch Job State Change`, pipeline queue only, `SUCCEEDED` and `FAILED` only, notifier as target, dead-letter queue and retry policy.
- [ ] 2.8 Migrate and verify all historical S3 bucket data including working files and scan records, remap owners, rebuild the job image, verify quota and test the new stack before a reviewed client cutover; retain the source.
- [ ] 2.9 `terraform validate` and `plan` in the chosen account; owner reviews and applies.

## 3. API: device registration

- [ ] 3.1 Add `POST /devices` to `splat/api/handler.py`: owner from the JWT `sub`; body has `deviceId`, `token`, `environment`, optional name and app version; validate nonempty hexadecimal token without a fixed length, `sandbox` or `production`, and a bounded device id. Upsert the row.
- [ ] 3.2 Add `DELETE /devices/{deviceId}`: remove only a row belonging to the caller; answer 204 whether or not it existed.
- [ ] 3.3 Cap devices per user (ten) and drop the least recently seen when the cap is exceeded.
- [ ] 3.4 Add the two routes and `DELETE` to CORS in `splat/infra/api.tf`; grant the API role `dynamodb:PutItem`, `DeleteItem`, `Query` on the devices table.
- [ ] 3.5 Tests: register, refresh, remove, owner isolation (one user cannot see or delete another's row), bad token, bad environment, duplicate register, 401 without a JWT.
- [ ] 3.6 Deploy to Utmost Solutions and test both routes with a real access token without exposing it.

## 4. App: permission, registration, tap

- [ ] 4.1 Native notification module: request authorization, `registerForRemoteNotifications`, token callback, foreground presentation, notification response callback. No prompt at launch.
- [ ] 4.2 Ask after the first scan upload with a one-line explanation, then the system prompt. If denied, continue without push and do not ask again.
- [ ] 4.3 Create a stable per-install `deviceId` in the Keychain and send `{deviceId, token, environment, deviceName, appVersion}` to `POST /devices` after sign-in, on every launch with permission, and when the token changes.
- [ ] 4.4 On sign-out, coordinate device removal with the session; resolve offline behavior before implementation so it meets the spec's privacy guarantee.
- [ ] 4.5 Handle a tap: read `scanId` and `state`, hold it until navigation is ready (cold start included), open the Viewer for ready or the scan's error for failed. Unknown scan goes to the scans list.
- [ ] 4.6 Tests: environment selection, token formatting, registration payload, sign-out call, pending tap navigation.

## 5. Notifier

- [ ] 5.1 Parse a captured `Batch Job State Change` event: pipeline queue only, terminal status only, scan id from the job parameters (or the fallback chosen after checking the event).
- [ ] 5.2 Read `ownerSub` and `name` from the scans table; missing scan logs and stops. Query the owner's device rows.
- [ ] 5.3 Read the matching environment-specific secret at cold start and cache it; build the ES256 JWT with `kid` and `iss`; cache the JWT for well under an hour.
- [ ] 5.4 Send over HTTP/2 to the host for each token's environment with `apns-topic`, `apns-push-type: alert`, `apns-priority: 10`, and a collapse id per scan and state. Parallel sends, short timeout.
- [ ] 5.5 Handle `200`, `400 BadDeviceToken` (drop or log), `410 Unregistered` (delete row), `403` (log key or team problem), `429` and `5xx` (bounded retry). Never fail the scan.
- [ ] 5.6 Text: scan name or "Scan ready"; success "Your splat is ready."; failure "Processing failed" plus a short stage when known. Payload has `scanId` and `state`, under 4 KB.
- [ ] 5.7 Tests with a fake APNs and fake clock: event parsing, text, payload, JWT headers and claims, each response code, duplicate event.

## 6. Test and record

- [ ] 6.1 Run the API, notifier and app unit tests; `terraform validate` and `plan`.
- [ ] 6.2 Debug build on the owner's iPhone: permission after the first scan, token row present, test notification delivered through the APNs sandbox.
- [ ] 6.3 Real success scan end to end: notification arrives after the job; tap opens the ready splat.
- [ ] 6.4 Real failure: notification says failed with a short reason; tap opens the failed scan; the scan's own status is unchanged.
- [ ] 6.5 Two devices: both notified; sign out one and it stops; sign in again and it returns.
- [ ] 6.6 Simulated `410` removes the row; simulated `403` is logged without a retry loop.
- [ ] 6.7 Later: TestFlight build with production APNs, repeating 6.3 and 6.4.
- [ ] 6.8 Update `docs/` and the README with the new team, bundle ID, account and how to rotate the APNs key, once the work is done and only with the owner's approval.

## Open Questions

- When to cut over after the full historical bucket copy is verified.
- Offline sign-out privacy behavior if server-side token removal fails.
- Whether the `splatstudio://` URL scheme stays.
- New Google iOS OAuth client, or only Cognito callback values?
- Permission ask after the first upload or after the first finished scan?
- Which later events notify: queued, long Spot wait, draft ready, cost threshold, floor plan.
- Failure text: raw reason or a fixed line with detail only in the app?
- TestFlight testers, and whether distribution goes beyond the owner.
- Token retention and the device cap per user.
