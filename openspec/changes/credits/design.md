# Design (draft, to discuss)

## Context

- The API is one Lambda (`splat/api/handler.py`) behind an HTTP API with a Cognito JWT authorizer (`splat/infra/scans.tf`), a DynamoDB table `splat-studio-scans` keyed by `scanId` with a `by-owner` GSI, and an S3 bucket whose `input/scan.mov` upload currently starts a Batch job (`splat/infra/trigger.tf`). `scan-review-before-upload` replaces that trigger with `POST /scans/{id}/process`, which is where a reservation belongs.
- GPU: AWS Batch on Spot g6/g5 xlarge/2xlarge, 1 GPU, price-capacity-optimized (`splat/infra/batch.tf`); the job times out at 5400 s (`job_timeout_seconds`) and Batch retries a host failure once (`attempts = 2`).
- Estimates (development account, 2026-12-08): Spot $0.63-0.83/h in us-east-1; billed time is about the run plus 5 minutes; 15 real runs, median 24 minutes, range 5-52; so about $0.31-0.41 a typical run and $0.60-0.79 at the worst seen; storage, API and downloads add 1-2 cents. Plan $0.50 a run, up to about $1.
- Run time does not track video size, so neither the app nor the user can predict GPU minutes at Send.

## Unit and price

The options, against the owner's two phrases ("$10 worth of credit", "a credit is basically usage"):

- **(a) Dollars of balance, a flat price per run, tiered by a length cap.** Matches the $10 literally, but a balance in dollars reads as dollars of GPU, and a run costs $2 of it: the number is a price, not a currency, and every screen has to say so.
- **(b) Metered GPU minutes.** Matches "usage" most literally, but minutes are unpredictable (5-52 seen), so the price is unknown before Send and a long run can outrun a prepaid balance into debt.
- **(c) 1 credit = 1 run.** Simplest to read, but every run looks equal when costs differ tenfold, and the tail has no price.

**Recommendation: (a) with the unit called a credit.** A whole-number balance; 1 credit is $2 of list price; a run costs 1 credit for a video up to 3 minutes, 2 credits for 3 to 10 minutes, shown before Send; the $9.99 pack buys 5. Video length is a price tier and a cap, not a cost signal, because run time does not follow it; the cap bounds the tail.

Numbers (estimates). A $9.99 pack nets $8.49 at 15% (Small Business Program) and $6.99 at 30%, so $1.70 or $1.40 a credit:

| Run | Credits | Net at 15% | Margin, planned $0.50 | Margin, worst seen $0.80 | Margin, 90-min timeout $1.31 |
| --- | --- | --- | --- | --- | --- |
| up to 3 min | 1 | $1.70 | $1.20 (71%) | $0.90 (53%) | $0.39 (23%) |
| 3 to 10 min | 2 | $3.40 | $2.90 (85%) | $2.60 (76%) | $2.09 (61%) |

| Run | Credits | Net at 30% | Margin, planned $0.50 | Margin, worst seen $0.80 | Margin, 90-min timeout $1.31 |
| --- | --- | --- | --- | --- | --- |
| up to 3 min | 1 | $1.40 | $0.90 (64%) | $0.60 (43%) | $0.09 (6%) |
| 3 to 10 min | 2 | $2.80 | $2.30 (82%) | $2.00 (71%) | $1.49 (53%) |

Every tier stays positive at the worst seen run even at 30%; the only thin cell is a 1-credit run at the 90-minute timeout with a 30% fee. Alternative: 6 credits for $9.99 ($1.42 / $1.17 a credit). More generous, but at 30% a 1-credit run at the timeout goes negative ($1.17 - $1.31). Recommend 5.

Batch retries a host failure; the user pays once and we pay twice, which the margin absorbs.

## First free run

- Once per Cognito user (`sub`), the identity scans already use (`ownerSub`).
- Implemented as a grant, not a special case: the first time a run is authorised and the user has no credits, write a `grant` entry (source `free`, 1 or 2 credits for that run's tier) and reserve it like any other. It is spent only when the run settles SUCCEEDED; a failed or cancelled run releases it and it is still there. One code path for free and paid runs, and "first run free" survives our own failures.
- Abuse: signup is invite-only today (`INVITED_EMAILS`, `splat/infra/auth.tf`), so a fresh Google account is not free; if signup opens, it is.
- Mitigation: DeviceCheck's two bits per device per developer team (bit 0: free run claimed), read and set by the credits Lambda. Needs the paid team (utmost-solutions) and a `.p8` key. App Attest is stronger per install but weaker per person (a reinstall is a new instance) and needs an assertion per request; DeviceCheck now, App Attest only if fraud appears. DeviceCheck is per device, so one phone gives one free run to whoever uses it, which is acceptable. When the bits cannot be read (offline, unsupported device), fall back to the per-user flag rather than block a real first run.
- Cost: about $0.50 a signup typical, $0.80 at worst. An acquisition cost, not a refund.

## Ledger

- One DynamoDB table `credits`, partition key `ownerSub`, sort key:
  - `balance`: `credits` (number), `updatedAt`, `appAccountToken`, `freeRunUsedAt`.
  - `<kind>#<idempotencyKey>`: `kind` (grant, purchase, reserve, settle, release, refund, clawback), signed `credits`, `scanId`, `runId`, `transactionId`, `productId`, `source`, `environment`, `createdAt`, `note`.
- The sort key is the idempotency key: `reserve#<scanId>#<runId>`, `settle#...`, `purchase#<transactionId>`, `refund#<notificationUUID>`. Each operation is one `TransactWriteItems`: put the entry with `attribute_not_exists`, and move the balance (`SET credits = credits +/- :n`, with `ConditionExpression: credits >= :n` when it goes down). A retry fails the put and writes nothing.
- Reserve on `POST /scans/{id}/process`; settle when the run succeeds (the job's last step, plus a lazy settle when the API sees a ready scan); release on FAILED, on cancel before the job starts, and on a reservation older than the job timeout that never settled (a sweeper on a schedule).
- A `by-time` GSI (partition `ownerSub`, sort `createdAt`) sorts the receipt list. The sweeper scans reservation entries by age; a `by-kind-time` GSI can replace that if the table grows.
- The balance is a materialised sum of the entries. A scheduled check, and a test on recorded entries, assert the two agree.
- A refund can take the balance below zero: allow it, because the GPU time is already spent. Write the `clawback` for the full amount, keep every scan and splat, and refuse new runs while the balance is negative. Buying again clears the debt.

## Purchases

- StoreKit 2 in a new `Modules/Credits`: `Product.products(for:)` for the consumable (id to be chosen, e.g. `com.utmost.splatstudio.credits.pack5`), `purchase(options: [.appAccountToken(token)])`, and a `Transaction.updates` listener for interrupted purchases and Ask to Buy. `finish()` only after the server has credited, so a failed server call is redelivered rather than lost.
- `appAccountToken` is a random UUID stored per user (not the Cognito sub, to keep the user id out of Apple's records). It is how a notification finds its user.
- Server verification: `POST /credits/purchase` takes the transaction id; the credits Lambda asks the App Store Server API (`GET /inApps/v1/transactions/{id}`, with a cached ES256 token signed by the team's key) and credits only if the bundle id, product id and environment match and the transaction is not revoked. The transaction id is the idempotency key, so a duplicated call credits once.
- Refunds: `POST /appstore/notifications`, no JWT; the JWS `signedPayload` chain is verified against Apple's root. It handles REFUND and REFUND_REVERSED, maps `appAccountToken` to the user, and claws back what that purchase granted. Sandbox and production notifications differ by `environment`, and a sandbox purchase must not credit production (a table per environment).
- A separate `credits` Lambda rather than more routes in `handler.py`: the App Store key, the JWT signing and a longer timeout stay out of the scan API (`timeout = 10`), and the notifications route needs no authorizer, which the scan API's `for_each` route set applies to every route. Both share `ledger.py`.
- Web checkout (Stripe) later: a Checkout session and a webhook writing the same `purchase` entry with `source=stripe`. Apple still requires IAP to be offered (3.1.3(b)), and the US external-purchase-link rules changed after Epic v. Apple (2025) and are still in appeals: verify the current rules before relying on a web link in the app.
- Tax: Apple collects and remits sales tax and VAT on IAP; a web sale would be the owner's to handle (Stripe Tax).
- This is not legal advice. 3.1.1, 3.1.3(b) and 5.1.1(v) are summarised here, not interpreted for the owner.

## UX

- Balance: a row on the menu ("Credits: 3", "Buy credits") and, on Review beside Send, "This run costs 1 credit. You have 3."
- The paywall appears at Send only when the free run is used and the balance is short: what a credit buys (one cloud build of a video up to 3 minutes; 3 to 10 minutes costs 2), the pack price from StoreKit's `displayPrice` (localised), "credits do not expire", Buy, Not now. Before the first run: "Your first build is free."
- After a purchase, return to Send with the new balance; the user presses Send again rather than a run starting by itself.
- Receipts: a credits screen listing entries (date, what, plus or minus credits, price paid), from `GET /credits` (balance and entries).
- The web header shows the balance and says buying is in the app.

## Risks / Trade-offs

- [A failed or cancelled run is free to the user] -> we pay about $0.50 each, and a host retry can pay twice. Watch the failure rate.
- [Spot prices move] -> the tier prices carry about three times headroom on a typical run, but the 1-credit tier at the job timeout is thin at 30%. Re-check the prices quarterly.
- [Long runs] -> 52 minutes seen; the 5400 s timeout bounds a run at about $1.31, which a 2-credit run covers.
- [Refund abuse: buy, spend, refund] -> the negative balance blocks further runs, but the GPU spend is lost; Apple may decline the refund. A second DeviceCheck bit if it repeats.
- [Credits never expire] -> an unbounded promise. At $2 list against $0.50 cost it is small, but it is a liability to carry.
- [Two environments] -> a sandbox purchase must never touch production credits.
- [Which AWS account] -> the backend is in the development account (`000000000000`) today and `push-notifications` moves it to `000000000000` with the paid Apple team. The ledger, the App Store keys and the notifications endpoint should live in the account that owns the app; the cost figures above come from the development account.
- [Account deletion] -> unused credits are forfeited (5.1.1(v)); the deletion screen must say so, and a negative balance is written off.
- [Apple fees] -> 15% under the Small Business Program, 30% otherwise. The numbers above survive both except the 1-credit timeout case.

## Open Questions

- Pack size and tier prices (5 credits for $9.99 recommended), the video length cap (10 minutes recommended), and whether a 3-credit tier is needed above it.
- Whether the free run is per user (recommended) or per device, and whether it covers a reprocessed run from `scan-runs` as well as a first upload.
- DeviceCheck now, or only if abuse appears (it needs the paid team and a key).
- Bundle id and product id for the consumable, and whether the pack is the only product at launch.
- When web checkout lands, and whether the balance shows on the web at launch.
- The AWS account (recommendation above), and whether the move happens before or after credits.
- Whether to show the measured cost from `scan-cost-tracking` beside the credit price, so the margin is visible in the app.
