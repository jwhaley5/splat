# Spec Delta

## Purpose

Let a person pay for what a cloud build uses: one free build to try, then credit bought in the app and spent on GPU runs, with a record of both.

## ADDED Requirements

### Requirement: A balance of credits
The service SHALL keep one whole-number balance of credits per user, and the app SHALL show it.

#### Scenario: Balance shown
- **WHEN** a signed-in user opens the menu or a scan's Review
- **THEN** the app shows their credit balance

#### Scenario: Credits never expire
- **WHEN** a user keeps credits unused for a year
- **THEN** the balance is unchanged

#### Scenario: One balance
- **WHEN** credits are bought on the web, once web checkout exists
- **THEN** the same balance is shown and spent in the app

### Requirement: A run's price is known before it starts
The app SHALL show what a run costs in credits before the user sends it, and the service SHALL NOT start a GPU job whose credits it has not reserved.

#### Scenario: Short video
- **WHEN** the user opens a scan whose video is under 3 minutes
- **THEN** Send shows that the run costs 1 credit and what the balance will be after it

#### Scenario: Long video
- **WHEN** the video is 3 to 10 minutes
- **THEN** the run costs 2 credits, and a video over 10 minutes is refused with the reason

#### Scenario: Balance too low
- **WHEN** the user has no credits and no free run left and presses Send
- **THEN** the app offers the pack and no job starts

#### Scenario: Job starts only after a reservation
- **WHEN** the service starts a GPU job for a scan
- **THEN** the run's credits were reserved first, in the same request

### Requirement: The first run is free
Each user's first run SHALL be free, and SHALL be spent only when that run succeeds.

#### Scenario: First run succeeds
- **WHEN** a user with no credits starts their first run and it succeeds
- **THEN** no credit is taken, and the next run asks for the pack

#### Scenario: First run fails
- **WHEN** the first run fails, or is cancelled before it starts
- **THEN** the free run is still available for the next attempt

#### Scenario: One free run per person
- **WHEN** a second account signs in on a device that already claimed a free run
- **THEN** the device does not grant a second one

### Requirement: Buy credits in the app
Credits SHALL be sold as an In-App Purchase consumable, and SHALL be credited only after the server has verified the purchase with Apple.

#### Scenario: Purchase
- **WHEN** a user buys the pack and Apple approves the transaction
- **THEN** the balance rises by the pack's credits once, even if the app retries the request

#### Scenario: Verification fails
- **WHEN** the server cannot verify the transaction
- **THEN** no credits are given, the transaction is left unfinished, and the app shows the failure

### Requirement: Refunds claw credits back
A refund SHALL remove the credits that purchase granted, and a balance MAY go negative.

#### Scenario: Refund after spending
- **WHEN** Apple refunds a pack the user has already spent
- **THEN** the credits are clawed back, the balance may go below zero, the user's scans are kept, and further runs are refused until the balance is positive again

### Requirement: A record of every change
Every change to a balance SHALL be an append-only ledger entry with its reason, and the app SHALL show the history.

#### Scenario: History
- **WHEN** the user opens the credits screen
- **THEN** it lists each grant, purchase, run and refund with its date and credits

#### Scenario: Retried request
- **WHEN** the same reserve, settle or purchase is received twice
- **THEN** the balance changes once

### Requirement: Account deletion forfeits unused credits
Deleting an account SHALL forfeit its unused credits, and the app SHALL say so before the account is deleted.

#### Scenario: Delete with credits
- **WHEN** a user with credits deletes their account
- **THEN** the app states that the credits are forfeited, and after deletion the balance is gone
