# Proposal

## Status

PLANNED, to discuss (owner, 2026-12-08: a user's first cloud run is free; after that the app asks the user to buy a $10 pack of credit, spent on GPU runs; a credit is "basically usage"). Nothing is built. It builds on `scan-review-before-upload`, whose `POST /scans/{id}/process` is the only thing that starts a GPU job, and on `push-notifications`, which moves the app to the paid Apple team (utmost-solutions) and the backend to the owner's personal account (`000000000000`).

## Why

Every cloud build costs about $0.50 of GPU time (estimate), and today anyone who signs in can start as many as they like; the invite list is the only limit. The owner wants the app to stand on its own: one free build to show what it does, then a $10 pack of credit that pays for builds. Apple requires digital services used in the app to be sold as In-App Purchase consumables (App Review Guidelines 3.1.1), so the pack is an IAP, and credits bought that way may not expire.

## What Changes

- **A credit is usage.** Each user has a whole-number balance. A run costs 1 credit for a video up to 3 minutes and 2 credits for 3 to 10 minutes, shown before Send. A $9.99 pack buys 5 credits; credits do not expire.
- **The first run is free**, once per person, and is spent only when a build succeeds.
- **A ledger** in DynamoDB: append-only entries (grant, purchase, reserve, settle, release, refund, clawback) and a balance. A run's credits are reserved when it is authorised, settled when it succeeds, released when it fails or is cancelled before it starts.
- **Buying** with StoreKit 2; the server verifies the signed transaction with Apple before crediting, and App Store Server Notifications V2 claw credits back on refunds.
- **The balance and receipts** appear on the menu and Review; the paywall appears at Send only when the free run is gone and the balance is short. Account deletion forfeits unused credits, and the app says so.
- Later, a web checkout (Stripe) writes to the same ledger. It cannot replace IAP: 3.1.3(b) lets credits bought on the web be used in the app only because the app also offers IAP.

## Capabilities

### New Capabilities
- `credits`: what a build costs, a balance to pay for it, buying credit, and the record of both.

### Modified Capabilities
- None. `scan-processing` and `scan-cloud-status` keep their behaviour; a run that cannot be paid for simply does not start.

## Impact

- API: `splat/api/handler.py` reserves in `POST /scans/{id}/process`; a new `ledger.py`; a new `credits` Lambda for the balance, purchases and Apple's notifications. `archive_file` for the scan API moves from `source_file` to `source_dir` so both functions share `ledger.py`.
- Infra: a `credits` DynamoDB table, routes, a sweeper, and the App Store Server API and DeviceCheck keys in Secrets Manager.
- App: a new `Modules/Credits` (StoreKit 2, DeviceCheck), balance and paywall on `MenuScreen` and `ScanReview`, a credits screen.
- Web: the balance in the header; buying stays in the app.
- Owner: App Store Connect (a consumable product, the Server Notifications URL, Small Business Program enrolment), a DeviceCheck key, an App Store Server API key.
