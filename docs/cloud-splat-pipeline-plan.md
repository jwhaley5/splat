# Cloud splat pipeline: plan

Status: draft, 2026-12-05. Owner: John Whaley.

> **Current state:** see [status-2026-12-06.md](status-2026-12-06.md). Several decisions here changed during the build: training uses gsplat (Brush does not run in the container), ARKit capture exists and drives a metric alignment step, the job image is built in CodeBuild as two layers, and COLMAP defaults to exhaustive matching.

This plan turns the original "Gaussian splatting for home inspections" notes into a build plan for **Splat Studio**, the standalone Nitro UI app in `SplatStudio/`. It is not part of the inspections app. The first target is the **development** AWS account. Once the pipeline works there, it moves to the customer account.

**Where things live.** Everything on the backend (job container, Terraform infrastructure, upload and status API, web viewer) lives in this `image-gen` repository, under `splat/` (section 2.1). The iOS app stays in `SplatStudio/` and talks to the backend only through the upload and status API and the files in S3.

## 1. What changed from the original notes

| Original notes | This plan |
|---|---|
| Feature inside the React Native inspections app | Standalone iOS app (Nitro UI, not React Native). Android capture is not implemented. |
| Inspector tags a room (kitchen, bedroom) | A scan has a free-text name. Room tags, hotspots, floor plans and the vmfhomes.com viewer are out of scope until the pipeline is proven. |
| ARKit/ARCore capture guidance in React Native | Deferred. The first step is to make plain video capture reliable (section 5). |
| Nerfstudio splatfacto for training | Train with **gsplat** directly (section 3). |
| Deep Learning AMI | AWS Batch picks the ECS GPU-optimized AMI for G5/G6 instances. The container carries the CUDA toolchain. |
| customer AWS account | development account first. Every account-specific value is a parameter so the move is a redeploy (section 9). |

What already exists in this repo, so we do not rebuild it:

- The app records silent video and stores scan records in SQLite. Statuses are `recording`, `finalizing`, `complete`, `interrupted` and `failed` (`src/scanStore.ts`). Videos are `Scans/<id>.mov` in Documents.
- `scripts/reconstruct_scan.py` (repo root) extracts frames with ffmpeg and runs COLMAP through `pycolmap==4.2.1` on the CPU. It writes `images/`, `sparse/0/`, `sparse-points.ply` and `summary.json`. This is stages 1 and 2 of the pipeline.
- `Modules/SplatView` is still a scaffold. The README plans a MetalSplatter-based viewer.
- The root `Dockerfile` and README already describe running a GPU container on AWS Batch for image generation, so the pattern is not new here.

## 2. Goal and scope

**Goal:** record a slow video of a room or object on an iPhone, upload it, get a Gaussian splat back, and view it.

**In scope**
1. A cloud job: video in S3, splat (SPZ and PLY) out in S3.
2. A job container: frame extraction, COLMAP, gsplat training, cleanup, SPZ export.
3. AWS infrastructure as code (Terraform), parameterized for a second account.
4. Upload and status in the app.
5. A viewer: native in the app (MetalSplatter) and a small web page (Spark) for sharing.
6. Capture quality settings in the existing Camera module.

### 2.1 Repository layout

```
image-gen/
  src/image_gen/            existing image generation package (unchanged)
  web/                      existing Image Studio frontend (unchanged)
  scripts/reconstruct_scan.py   existing; moves into splat/pipeline in Phase 1
  SplatStudio/              the iOS app (own folder, own toolchain: bun, Xcode)
  docs/                     this plan
  openspec/                 specs; add a splat-pipeline spec when Phase 1 starts
  splat/
    pipeline/               job container
      pyproject.toml        own uv project and lockfile, separate from image-gen
      Dockerfile            CUDA devel base, linux/amd64
      src/splat_pipeline/   run_job.py, frames, colmap, train, clean, export, status
      tests/
    infra/                  Terraform root module
      modules/              storage, batch, trigger, api, viewer
      envs/                 development.tfvars, customer.tfvars (account, region, prefix)
      backend/              one-time state bucket setup, per account
    api/                    Lambda handlers: presigned upload URLs, job status
    viewer/                 static Spark web viewer
```

Decisions behind this layout:
- **A separate uv project under `splat/pipeline`, not a second package in the root `pyproject.toml`.** The root project is image generation (SDXL, diffusers). The splat job needs a different CUDA base image and compiles gsplat kernels, so sharing one lockfile and one Docker image would slow both and couple their upgrades. The root `Dockerfile` stays as is.
- **`SplatStudio/` stays independent.** It already has its own `package.json`, `bun.lock` and Xcode project. The backend never imports app code. The shared contract is the S3 key layout (section 4.1) and the API in `splat/api`, which should be written down as an OpenAPI file so the app and backend can change separately.
- **Infrastructure tool: Terraform** (v1.15.2 is installed locally; the AWS provider is pinned in a lock file that is committed). It was chosen over AWS CDK by preference, and customer uses Terraform widely (per John), so the same code can be handed to the customer platform team in a format they already review and run. Terraform needs a remote state location per account, covered in section 9.
- **Root `.gitignore`** needs entries for `splat/infra/.terraform/`, `*.tfstate*`, `*.auto.tfvars` with secrets, and any `splat/**/.venv/`. Commit `.terraform.lock.hcl`. The existing `/reconstructions/` ignore stays.
- **CI** is not set up in this repo yet. Phase 2 should add at minimum: pipeline unit tests, `terraform fmt -check`, `terraform validate`, and a Docker build.

**Out of scope for now:** hotspots, floor plans, multi-room tours, vmfhomes.com integration, internal-user access control beyond a shared prototype, Android, on-device training, Polycam integration (kept as a comparison, section 8).

## 3. Verified facts that shape the design

Checked on 2026-12-05. "Observed" values come from AWS or GitHub on that date.

**Training library.** Nerfstudio is effectively dormant. Its last commit was 2025-07-29 and its last release (v1.1.5) was 2024-11-11. Its docs and README still target CUDA 11.8 and PyTorch 2.1. gsplat, the library under Nerfstudio's splatfacto, is active (last push 2026-12-03, Apache-2.0). The PyPI release (1.5.3) is from July 2025, so pin a git commit, not PyPI. gsplat's `examples/simple_trainer.py` reads a COLMAP dataset directly, which matches what `reconstruct_scan.py` already writes. The notes call CUDA, PyTorch and splatting library compatibility the fiddly part, and a dormant Nerfstudio makes it worse.

Alternatives, not chosen for now:
- Brush (Apache-2.0, WebGPU/Burn): trains on Apple Silicon and runs without CUDA. Worth trying on the Mac for a free first quality check. Its last release (v0.3.0) is from September 2025.
- LichtFeld Studio: active, but GPL-3.0. Do not embed it in a product without a license review.

**COLMAP.** `pycolmap` 4.2.1 is current on PyPI and the CPU wheel is what the script uses now. A CUDA wheel, `pycolmap-cuda12` 4.2.1, exists for Linux x86-64 and allows GPU SIFT. GLOMAP (a faster global mapper) was archived; the repo is read-only.

**glTF.** The Khronos repository lists `KHR_gaussian_splatting` as "Complete, Ratified by the Khronos Group". The notes' "early September 2026" date appears in one secondary source only, so treat it as unverified. Compression for glTF is a separate SPZ-based extension still reported as draft. So SPZ stays the delivery format and glTF is an optional later export.

**Viewers.** Spark (Three.js, MIT, v2.4.0, October 2026) loads `.ply`, `.spz`, `.splat`, `.ksplat` and `.sog`. MetalSplatter (MIT, release 1.0.1 from February 2026) supports PLY, SPZ and SPLAT and needs iOS 18, per the existing README plan.

**SPZ coordinates.** SPZ stores data in RUB (OpenGL/three.js), while trained PLY files are usually RDF. The export step must pass the source coordinate system explicitly or scenes load rotated or mirrored.

**AWS Batch.** For managed compute environments that list `g5` or `g6` instances, Batch uses an ECS GPU-optimized AMI. AWS recommends automated retries for Spot (1 to 3 to start; the retried job goes to the front of the queue), keeping jobs short, and diversifying instance types. Batch jobs can be submitted by EventBridge rules.

**development account** (profile `development`, account `000000000000`, user `project-owner`, us-east-1):
- Service quotas: 64 vCPUs for All G and VT Spot Instance Requests, 768 vCPUs for Running On-Demand G and VT instances. A `g5.xlarge` or `g6.xlarge` is 4 vCPUs, so quota is not a blocker.
- No AWS Batch compute environments exist yet. There is no Terraform state bucket for this project yet, so create one first (section 9). No CDK bootstrap is needed.
- The default VPC exists. The account is Control Tower managed, so expect guardrails; check before assuming internet egress, public buckets or CloudFront will work as designed.

**Price observations (us-east-1, Linux).**

| Instance | GPU | Spot, last 24 h range ($/h) | On-demand ($/h) |
|---|---|---|---|
| g4dn.xlarge | T4, 16 GB | 0.20 to 0.25 | not checked |
| g6.xlarge | L4, 24 GB | 0.66 to 0.75 | about 0.80 |
| g5.xlarge | A10G, 24 GB | 0.78 to 0.96 | about 1.01 |
| g6e.xlarge | L40S, 48 GB | 1.58 to 1.80 | about 1.86 |

Spot figures come from `aws ec2 describe-spot-price-history` on the development profile. On-demand figures come from third-party price lists, not the AWS Price List API, so confirm them before quoting. g6e Spot is near its on-demand price, so skip it. g4dn is cheap and should be benchmarked; the T4 is slower, so it may not win on cost per room.

## 4. Pipeline design

```
iPhone app
  record .mov  ->  presigned multipart upload  ->  S3 input/
                                                     |  (S3 -> EventBridge)
                                                     v
                                          EventBridge rule -> AWS Batch SubmitJob
                                                     |
                                    Spot GPU instance (G6/G5), job container
                                      1. ffprobe + frame extraction + blur filter
                                      2. COLMAP (GPU SIFT, matching, mapping)
                                      3. quality gate on registration
                                      4. gsplat training (about 30k steps)
                                      5. cleanup (floaters)
                                      6. export PLY + SPZ + preview + summary.json
                                                     |
                                                     v
                                       S3 output/  +  status.json
                                                     |
                      CloudFront (OAC) <- web viewer (Spark)      iOS viewer (MetalSplatter)
```

### 4.1 S3 layout

One bucket per environment, keyed by the app's scan ID (the app already restricts IDs to `[a-zA-Z0-9-]`, which keeps keys safe):

```
scans/<scanId>/input/scan.mov
scans/<scanId>/work/            (optional: frames and COLMAP model for debugging)
scans/<scanId>/output/scene.spz
scans/<scanId>/output/scene.ply
scans/<scanId>/output/preview.jpg
scans/<scanId>/output/summary.json
scans/<scanId>/status.json      {state, stage, message, updatedAt}
```

Notes:
- Block public access, SSE-S3 or KMS, versioning off for `work/`, lifecycle rule to expire `work/` after 7 days.
- The trigger fires on `input/scan.mov` only. The upload is multipart, and EventBridge sends `Object Created` only after the upload completes.

### 4.2 Trigger

Enable EventBridge notifications on the bucket. Add an EventBridge rule matching `Object Created` with key suffix `/input/scan.mov` and a Batch `SubmitJob` target. Pass the bucket and key as job parameters through an input transformer. This avoids CloudTrail data events. Use an SQS dead-letter queue on the rule target and a retry policy.

Add Step Functions only if the app later needs richer status or fan-out per room. For the proof of concept, the job writes `status.json` itself.

### 4.3 AWS Batch

- Managed EC2 compute environment, `minvCpus: 0`, `SPOT_PRICE_CAPACITY_OPTIMIZED` allocation (the Batch docs name `SPOT_CAPACITY_OPTIMIZED`; check which strategies the pinned AWS provider version accepts), and instance types `g6.xlarge`, `g5.xlarge`, `g6.2xlarge` and `g5.2xlarge` to diversify. Cap `maxvCpus` low (for example 16) to bound cost.
- A launch template with a larger EBS root volume (start with 100 GB gp3). The default is too small for frames, the COLMAP database, checkpoints and a CUDA container image.
- Job definition: 1 GPU, 4 to 8 vCPUs, memory matched to the instance, retry strategy of 2 attempts, timeout of 90 minutes (kill runaway reconstructions).
- A second queue backed by an on-demand compute environment, used by hand to rerun a job that keeps being reclaimed.
- Retry only on infrastructure failures (Spot reclaim, host errors). A bad reconstruction should exit with a specific code and **not** retry, otherwise you pay for the same failure three times.

### 4.4 Job container

Base image: an NVIDIA CUDA **devel** image (the compiler is needed because gsplat compiles CUDA kernels), with Python managed by `uv`, `ffmpeg`, `pycolmap-cuda12==4.2.1`, a pinned PyTorch wheel, and gsplat pinned to a git commit. Push the image to ECR in the same region.

Pin and record in the container: the CUDA version, the PyTorch version, the gsplat commit, and the COLMAP version. Write them into `summary.json`. The host driver on the ECS GPU AMI must support the container's CUDA version. Verify this on the first run with `nvidia-smi` and a smoke test before anything else, and write the working combination down in this file.

Entry point `run_job.py` takes `--input s3://...` and `--output s3://...` (plus an optional `--config`). It builds on `scripts/reconstruct_scan.py`. Changes needed to that script:
- Choose the GPU for feature extraction and matching when CUDA is available (`pycolmap.Device.auto` or `cuda`).
- Add a blur filter. Sample more frames than needed, score each with variance of the Laplacian, and keep the sharpest per time window. Aim for about 150 to 300 frames per room.
- Use exhaustive matching for up to about 300 frames (it is fast on GPU and handles the loop where the inspector returns to the start). Sequential matching only misses that loop closure unless loop detection is added.
- Accept an S3 input and write a `status.json` update at each stage.
- Keep the current local behavior and flags so Mac runs still work.

Stages and gates:

| Stage | Output | Fail when |
|---|---|---|
| Probe | duration, resolution, fps, rotation | no video stream, shorter than 10 s, or longer than a set maximum |
| Frames | `images/` | fewer than 30 sharp frames |
| COLMAP | `sparse/0` | no model, or fewer than 70% of frames registered, or several disconnected models of similar size |
| Train | checkpoint, metrics | NaN loss, or out of GPU memory (retry once with fewer Gaussians or lower resolution) |
| Clean | trimmed Gaussians | fewer than a minimum count remain |
| Export | PLY, SPZ, preview | SPZ fails to round-trip |

The thresholds are starting guesses. Adjust them after the proof of concept.

Training notes:
- Hold out about every 8th frame, and log PSNR, SSIM and LPIPS on those frames. This is the only objective quality number the pipeline produces, so keep it in `summary.json`.
- Reduce spherical harmonics from degree 3 (48 color numbers) to degree 1 or 2 for delivery, if the visual quality is acceptable. This shrinks the file noticeably, and indoor walls are mostly diffuse.
- Cleanup is crude but useful: drop low-opacity Gaussians, drop very large Gaussians, and drop outliers far from the camera path. Floaters near windows and blank walls are the known weak spot, so show examples in the first review.
- Export `scene.ply`, then convert to `scene.spz` with the Niantic `spz` library (v3.0.0, MIT) and pass the source coordinate system. Keep the PLY for later re-export, since SPZ is lossy.

### 4.5 Failure handling

- The container catches exceptions, writes `status.json` with `state: failed`, a stage and a short, user-readable message ("only 31% of frames registered; try filming slower, with more overlap"), and exits with a stage-specific code.
- EventBridge rule on Batch job state changes (`FAILED`) as a safety net for crashes that never write `status.json`.
- CloudWatch Logs with a 14-day retention. One alarm: job failures per day above a threshold.

## 5. Capture quality (the app)

Capture quality decides the result more than any tuning in the cloud. Changes to `Modules/Camera/ios/HybridCamera.swift`, none of which need ARKit:

1. Lock focus, exposure and white balance when recording starts. Auto exposure and focus hunting change the look of the same surface between frames, which creates floaters and haze.
2. Record 4K at 30 fps if the device supports it, or 1080p at 30 fps otherwise. The extraction step downsizes to about 1600 px wide anyway, so higher resolution mainly helps feature detection.
3. Turn video stabilization off, or choose the least aggressive mode. Electronic stabilization warps the image and breaks the assumption of a single fixed camera model. The current COLMAP script uses `CameraMode.SINGLE`.
4. Use the main wide lens and do not switch lenses mid-scan. Zoom changes the intrinsics.
5. Show on-screen guidance: move slowly, keep overlap, cover different heights, avoid pointing straight at windows. Add a simple motion-speed warning from device motion (gyroscope) before any ARKit work.
6. Store capture metadata beside the video: device model, lens, resolution, fps, orientation, and whether stabilization was off. It helps debug failed reconstructions.

Later, optional: ARKit capture gives per-frame camera poses and intrinsics, which can seed or validate COLMAP, and gives live coverage feedback. It would replace plain AVFoundation recording, so keep it as a separate experiment.

## 6. App changes

**Database (migration 3).** Add a `scan_jobs` table, or columns on `scans`: `remote_state` (`not_uploaded`, `uploading`, `queued`, `processing`, `ready`, `failed`), `remote_stage`, `remote_message`, `uploaded_at`, `splat_key`, and `splat_downloaded_at`. Keep this separate from the existing local `status`, which only describes the recording. Run `bun run db:generate` after adding the SQL file.

**Upload.** Use presigned URLs for a multipart upload. The simplest path for the prototype is a small API (API Gateway with a Lambda function) that returns the URLs for a given scan ID. A long upload on cellular should survive the app going to the background, so use a background `URLSession` in a native module. Add retry and resume. The app must not hold AWS credentials. An alternative, Cognito identity pool credentials scoped to `scans/<identity>/*`, is heavier; use it only if the Lambda approach proves awkward.

**Status.** Poll `status.json` (through the same API) when the Scans screen is open. Push notifications can wait.

**Screens.** Add upload state and a Retry action to the Scans list, and a "View splat" action once `ready`.

**Viewer.** Implement `Modules/SplatView` as the README describes: MetalSplatter, pinned release, iOS 18, orbit, zoom, reset, loading and error states. Test repeated loads and app lifecycle on a physical iPhone.

## 7. Web viewer and delivery

- A small static page using Spark that takes a scan ID and loads `scene.spz`.
- Host in S3 behind CloudFront with Origin Access Control. CloudFront compresses poorly on SPZ (already compressed), so skip compression for `.spz`.
- Access for the prototype: CloudFront signed URLs or signed cookies, or an allow-list on the distribution, depending on what the Control Tower guardrails permit. A public viewer for real customer homes is a later decision.
- Test on a mid-range phone over a cellular connection, not only on a laptop. Keep a fallback (the preview image) for devices that cannot run the viewer.

## 8. Build versus Polycam

Findings from Polycam's site:
- Polycam has a **Reconstruction API** that takes photos (not video) and returns photogrammetry models and Gaussian splats by webhook. Splats are quoted at roughly 30 to 55 minutes. It is in limited availability on the Enterprise plan, enabled after a sales call, and billed per model with prepaid credits (price not published).
- There is also a Content API (REST) for listing captures and receiving webhooks about captures made in the Polycam app.
- It does not remove the need for the Splat Studio capture app, and the input format is Polycam's own session, not COLMAP.

Decision rule: build first, because the question to answer is quality on real rooms and the build is mostly assembling existing parts. Ask Polycam sales two questions in parallel: price per splat at, say, 500 and 5000 models a year, and whether video upload is supported. Compare the cost and quality against the per-room cost from the proof of concept.

## 9. Moving from development to the customer account

Design for the move from day one:
- One Terraform root module. No account IDs, region names, bucket names or role ARNs in code. Take them from variables, with one `.tfvars` file per environment (`development`, `customer`).
- **State.** Each account gets its own state: an S3 bucket with versioning and encryption, using Terraform's S3-native lock file (`use_lockfile`), no DynamoDB table needed on current Terraform. Create the bucket once with the small module in `splat/infra/backend/` (local state, applied by hand), then point the main module at it with a backend config file per environment. customer almost certainly has its own conventions (state backend, CI pipeline, module registry, provider and Terraform version pins, tagging, naming). Get a copy of one existing customer Terraform repo and match its layout, naming and tags from the start, so the move is a port and not a rewrite. Until then, keep the root module plain: no custom wrappers, official AWS provider resources only.
- Authenticate with the AWS profile (`AWS_PROFILE=development`), never with keys in variables.
- Name resources with a prefix from config.
- Use the same container image in both accounts. In customer, push to that account's ECR, or replicate from development.
- Do not depend on anything in the development account that customer will not have, such as personal IAM users or sandbox buckets.

Things that will probably differ in customer (not verified; confirm with the platform team):
- Spot GPU service quotas, permission boundaries, service control policies, required tags, VPC and subnet layout, and egress rules. In particular, a locked-down VPC may need endpoints for S3, ECR and CloudWatch, and a way to pull Python packages and model files at image build time rather than at run time.
- Encryption (customer-managed KMS keys), logging, and data retention requirements.
- Identity: customer users should authenticate through the company identity provider, not a shared link.
- Data handling: inspection videos can capture residents, personal belongings and documents. Decide on retention, deletion, and who may view splats before real inspections are captured.
- The CloudFront and domain setup for vmfhomes.com, and whether viewing from outside the company is allowed.

Keep a short "customer readiness" checklist in the repo and update it whenever the development account needs a manual step.

## 10. Costs

Assumptions are mine and should be replaced with measurements from the proof of concept.

Per-room wall-clock estimate on one GPU instance: image pull (3 to 5 min, large CUDA image, cold instance), frames and COLMAP (5 to 10 min), training (10 to 20 min), export (1 to 2 min). Total roughly 20 to 40 minutes.

At the observed Spot prices for g6.xlarge and g5.xlarge ($0.66 to $0.96/h), that is about **$0.25 to $0.65 per room**, or **roughly $1 to $3 per four-room house**, with some margin for retries. On-demand costs about 20% to 40% more. Storage and delivery are small: an SPZ is expected to be tens of megabytes per room, so S3 and CloudFront should cost cents per house at low traffic. Add the cost of the ECR image storage, CloudWatch Logs and the EBS volume.

Cost controls:
- `maxvCpus` cap, job timeout, concurrency limit on the queue.
- An AWS Budget with an alert on the account tag for this project.
- Lifecycle rules on `work/`.

## 11. Phases

**Phase 0: quality check without AWS (a day or two)**
- [ ] Record 5 or 6 room or object scans with the existing app. Include two bad ones on purpose (fast motion, a window in view).
- [ ] Run `uv run scripts/reconstruct_scan.py` on each on the Mac. Record registered frame ratios.
- [ ] Optional: train on the Mac with Brush from the COLMAP output, to judge quality before any AWS work.
- Exit: a short list of which scans reconstruct and why the others fail.

**Phase 1: one-off GPU run (a few days)**
- [ ] Create the `splat/` layout (section 2.1) and move `scripts/reconstruct_scan.py` into `splat/pipeline`. Update the path in `SplatStudio/README.md` at the same time.
- [ ] Build the container locally with a pinned CUDA, PyTorch, gsplat and COLMAP combination.
- [ ] Create the Terraform state bucket in the development account. Apply the bucket, ECR repository and Batch environments.
- [ ] Run one job by hand with `aws batch submit-job`. Fix the compatibility problems. Record the working versions here.
- [ ] Add GPU feature extraction, the blur filter and gates to the script.
- [ ] Export SPZ and view it in Spark on a laptop.
- Exit: one scan produces a viewable SPZ in S3. Measured wall-clock time and cost per room.

**Phase 2: automatic pipeline (about a week)**
- [ ] S3 to EventBridge to Batch trigger, `status.json`, failure paths, alarms, budget.
- [ ] Run all of the Phase 0 scans through it. Measure PSNR, SSIM, file size, time and cost per room.
- [ ] Benchmark g4dn, g5 and g6.
- [ ] Judge quality with real inspectors' videos: floaters, blank walls, windows, lighting.
- Exit: a table of results per scan and a go or no-go on quality.

**Phase 3: app integration**
- [ ] Capture settings (section 5).
- [ ] Migration 3, upload, status, retry.
- [ ] MetalSplatter viewer in `SplatView`.
- [ ] Web viewer on CloudFront.

**Phase 4: customer**
- [ ] Walk through section 9 with the platform and security teams.
- [ ] Apply the same Terraform root module with the customer `.tfvars` and backend config.
- [ ] Revisit multi-room tours, the inspections app, and vmfhomes.com once splat quality is accepted.

## 12. Risks

| Risk | Mitigation |
|---|---|
| Indoor rooms (blank walls, windows) fail to register in COLMAP | Gate early with a clear message. Coach the inspector on capture. Test exhaustive matching. |
| CUDA, PyTorch and gsplat version mismatch | Pin everything. Smoke test on the target instance in Phase 1. |
| Cold start dominated by the container pull | Keep the image lean. Consider a custom AMI with the image pre-pulled if start time matters. |
| Spot capacity shortage for G instances | Diversify instance types and Availability Zones. Keep an on-demand queue. |
| Long uploads from a phone fail | Background multipart upload with resume. |
| Floaters and haze make scenes look poor | Locked exposure, cleanup step, and a quality metric on held-out frames. Set expectations early. |
| Splat format and tooling change quickly | Keep PLY alongside SPZ. Keep glTF export as an option. |
| Resident privacy | Decide retention and access before capturing real inspections. |
| Nerfstudio-style dormant dependencies | Depend on gsplat and COLMAP, which are active, and pin commits. |

## 13. Open questions

1. Which region should the development deployment use? This plan assumes us-east-1, where the account's other resources live.
2. Which existing customer Terraform repo should be the template for layout, naming, tags, state backend and CI? Ask for one and copy its conventions into `splat/infra` in Phase 1. Decided so far: the Lambda that issues presigned URLs lives in this repo, in `splat/api`.
3. Do the Control Tower guardrails in the development account allow a public or signed CloudFront distribution?
4. How many videos and how many scans per day are expected in the first six months? This matters for the Polycam comparison.
5. Is a clip per room required, or should a whole-house video be supported as one scan? The original notes advise one clip per room because of drift and lighting changes.

## Appendix: corrections to the original notes

- The pipeline is described as "four stages" but lists five steps.
- The note on quaternions says the half-angle is used because q and -q describe the same rotation. The cause runs the other way. A rotation is applied as `q v q^-1`, which rotates by twice the angle stored in `q`, so the half-angle is stored. Because of that, q and -q give the same rotation.
- The note on Nerfstudio should say that the project has not had a release since November 2024 and has had no commits since July 2025, so its dependency pins lag. Use gsplat directly.
- The "Deep Learning AMI" suggestion does not fit AWS Batch well. Batch chooses an ECS GPU-optimized AMI for G5 and G6.
- The Khronos glTF extension's ratified status is confirmed in its specification. The September date is from one secondary source.
- GPU hourly prices in the notes were unchecked. Observed values are in section 3.
