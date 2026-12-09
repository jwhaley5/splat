# Tasks

PLANNED (2026-12-08). Answer the open questions in design.md first. Depends on `scan-review-before-upload` (the `POST /scans/{id}/process` route and Send) and, for the Apple side, `push-notifications` (the paid team and the personal account).

## 1. Decide

- [ ] 1.1 Owner: pack size and tier prices (recommended 5 credits for $9.99; 1 credit up to 3 minutes, 2 credits for 3 to 10), the video length cap, and whether a third tier is needed. Verify the margins in design.md against current Spot prices.
- [ ] 1.2 Owner: bundle id and product id for the consumable; Small Business Program enrolment; the App Store Server Notifications URL; a DeviceCheck key and an App Store Server API key (issuer id, key id, `.p8`) in Secrets Manager.
- [ ] 1.3 Owner: the AWS account for the ledger (recommended `000000000000`, with `push-notifications`).

## 2. Ledger

- [ ] 2.1 Terraform: a `credits` table (partition `ownerSub`, sort key, `by-time` GSI, point-in-time recovery, encryption), the API roles' access, and the job role's write access for settle. Verify `terraform plan` shows only additions.
- [ ] 2.2 `splat/api/ledger.py`: entries and balance; reserve, settle, release, purchase and clawback as one transaction each, keyed by idempotency key. Verify with tests for a short balance, a duplicated call and a release.
- [ ] 2.3 `GET /credits` returns the balance and the history. Verify with API tests.
- [ ] 2.4 A sweeper on a schedule releases reservations older than the job timeout that never settled or released. Verify on recorded rows.

## 3. First run free

- [ ] 3.1 Grant on the first authorised run, spent only on success. Verify with tests for success, failure and cancel.
- [ ] 3.2 DeviceCheck: read and set bit 0 in the credits Lambda, with the per-user fallback when the bits cannot be read. Verify against the DeviceCheck sandbox.
- [ ] 3.3 A second account on the same device after a reinstall still gets no free run (bit 0 set).

## 4. Charge for a run

- [ ] 4.1 `POST /scans/{id}/process` reserves the run's price before submitting the job and refuses with 402 when the balance is short. Verify with tests.
- [ ] 4.2 The job settles on success as its last step and releases on failure; the API settles lazily when it sees a ready scan. Verify one charge per run when both fire.
- [ ] 4.3 Cancel before the job starts releases; cancel after it starts does not.
- [ ] 4.4 Check on a real scan: a paid run charges once, a failed run charges nothing, and the balance equals the ledger.

## 5. Buy

- [ ] 5.1 `Modules/Credits`: load the product, purchase with `appAccountToken`, listen to `Transaction.updates`, finish only after the server confirms. Verify in StoreKit testing.
- [ ] 5.2 A `credits` Lambda with `POST /credits/purchase` (JWT) that verifies against the App Store Server API and credits once. Move the scan API's `archive_file` to `source_dir` so both share `ledger.py`; verify `terraform plan` and an unchanged scan API.
- [ ] 5.3 `POST /appstore/notifications` without JWT: verify the JWS chain, handle REFUND and REFUND_REVERSED, claw back by `appAccountToken`. Verify a sandbox notification does not touch production.
- [ ] 5.4 Check in sandbox: buy, spend, refund, and the balance at each step.

## 6. Show

- [ ] 6.1 Balance on the menu and Review; the run's price before Send; the paywall at Send when short; "your first build is free".
- [ ] 6.2 A credits screen with the history and the price paid.
- [ ] 6.3 Web: the balance in the header, with buying in the app.
- [ ] 6.4 Update `GPU_PRICE_PER_HOUR` in `SplatStudio/src/features/Scans/timeline.ts` to the 2026-12-08 figures, or take the estimate from `scan-cost-tracking`.

## 7. Operate

- [ ] 7.1 A check that each balance equals the sum of its entries, on a schedule or in tests.
- [ ] 7.2 Runbook: a stuck reservation, a refund that leaves a negative balance, a purchase that did not credit.
- [ ] 7.3 Account deletion states the forfeiture and writes off a negative balance (when account deletion lands).
