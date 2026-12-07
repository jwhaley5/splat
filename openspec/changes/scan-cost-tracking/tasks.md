# Tasks

PLANNED (2026-12-07). The range estimate on Review (`estimateGpuCost`) stays until these land.

## 1. Measure in the job

- [ ] 1.1 `cost.py`: read instance id, type, zone and life cycle from IMDSv2, the launch time from `ec2:DescribeInstances`, and the Spot price from `ec2:DescribeSpotPriceHistory`; On-Demand prices from a table. Verify with unit tests on recorded responses, including a failed lookup that leaves the cost unknown.
- [ ] 1.2 Terraform: allow the job role `ec2:DescribeSpotPriceHistory` and `ec2:DescribeInstances` (read-only). Verify with `terraform plan` showing only the policy change.
- [ ] 1.3 Per-stage cost from the stage timings, plus before-job time for the first job on an instance; write `cost` to `summary.json` and `status.json`, and `costTotal`, `costColmap` and `costTrain` to the scan table. Verify with tests on the status writer, then a real job.

## 2. Show it

- [ ] 2.1 API: pass `cost` through in the status and the cost totals in the list. Verify with API tests.
- [ ] 2.2 App: the timeline shows the cost beside the camera-positioning and training rows and the measured total; the estimate stays, labelled, for older scans. Verify on the phone with a new scan and an old one.

## 3. Reconcile with billing

- [ ] 3.1 Terraform: a daily billing data export (CUR 2.0, with resource ids) to S3. Verify a day's export lands.
- [ ] 3.2 A reconcile script or scheduled job joins billing line items to scans by instance id and time window and writes the billed cost (including idle time) back, marked as billed. Verify on a day with several scans that the totals match the bill.
