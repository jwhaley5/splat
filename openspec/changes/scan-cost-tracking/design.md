# Design

## Context

See proposal.md. Batch runs one job per GPU instance (each instance type has one GPU), on Spot, choosing among g6.xlarge, g6.2xlarge, g5.xlarge and g5.2xlarge with the price-capacity-optimized strategy. EC2 bills an instance per second from when it is running until it terminates. That includes boot and the 6.5 GB image pull before our code starts, and idle time after the job until Batch scales the instance in. An instance can also run a second queued job before it scales in.

## Decisions

**Measure in the job, at its start.** The job reads `instance-id`, `instance-type`, `placement/availability-zone` and `instance-life-cycle` from the instance metadata service (IMDSv2), and the instance's launch time from `ec2:DescribeInstances`. It then asks `ec2:DescribeSpotPriceHistory` for that type in that zone at that time. The price paid is set by the market price for the instance's zone, and Spot prices change slowly, so one reading per job is enough. On-Demand fallback instances use the On-Demand price from a small table in `cost.py`. Alternative: read Batch's job attempt details from the API; rejected because they carry the container instance but not the price.

**Cost per stage from the stage timings the job already records.** Stage cost = stage seconds x price per second. Before-job cost (boot and image pull) = job start time minus the instance's launch time, charged to the first job on that instance. Idle time after the job is unknown when the job finishes. It is reported as "not included" and covered by reconciliation.

**Write it where the app already reads.** `cost` in `summary.json` (full detail), `status.json` (`cost: {currency, perHour, instanceType, lifecycle, stages: {colmap: 0.31, ...}, beforeJob, total}`) and the scan table (`costTotal`, `costColmap`, `costTrain`), so the list and Review need no new requests.

**Reconcile later, against billing.** A daily billing data export (AWS Data Exports, CUR 2.0, with resource ids) to S3. A small script or job joins each instance id's line items to the scans that ran on it in that time window and writes the billed cost back to each scan. That catches idle time, rounding and anything the job could not see.

**Keep the estimate as a fallback.** Scans processed before this change have no measured cost. The app keeps showing the range estimate for those, labelled as an estimate.

## Risks / Trade-offs

[Spot price history is per zone and changes over time] -> read it for the instance's own zone at its launch time; accept a small error, and let reconciliation correct it.

[An instance running two jobs back to back] -> charge the before-job time to the first job only (the job sees whether the instance was already up before it started).

[Billing data arrives about a day later] -> show the job's measured cost at once, and replace it with the billed cost when reconciled, marking which one is shown.

[IAM permission changes in the shared development account] -> only read-only EC2 describe calls, through Terraform.

## Open Questions

- Whether to show cost on the scan cards in the list, or only on Review.
- Whether to include S3 storage and transfer per scan (a few cents a month), or keep the figure to compute.
