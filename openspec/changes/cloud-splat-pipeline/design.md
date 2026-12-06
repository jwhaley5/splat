# Design

## Context

The app already records scans (see `scan-capture`) and the repository has a CPU-only COLMAP script. Nothing turned a recording into a splat, and nothing told the user what happened to it. This is a prototype in the development AWS account; the same code should later deploy to another account by changing variables. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- A scan reaches a splat with no manual step, and the app shows progress and timings.
- Cost stays low and bounded; idle costs near zero.
- Another account is a new variables file, not a rewrite.
- Failures are explained in plain language.

**Non-Goals:**
- In-app splat viewer, push notifications, per-user authentication, background uploads, deletion, SPZ export.
- Generative enhancement of frames or splats.

## Decisions

**Pipeline shape: one Batch job with checkpoints.** Frames, COLMAP and training run in one container; the reconstruction result is saved to storage so training can repeat without reconstructing. Alternative: three jobs or Step Functions. Rejected for now: the stages share a large dataset and the first version needs no fan-out.

**Trigger: S3 object created -> EventBridge -> Batch SubmitJob.** The rule fires only on the video's key suffix, so uploading the pose file first never starts a job. Alternative: a Lambda to start the job; rejected as extra code with no benefit.

**Training with gsplat (CUDA), not Brush.** Brush ran locally on Apple Silicon but the NVIDIA Vulkan driver could not create an instance in the container even with all libraries present. gsplat uses CUDA, which works on the GPU instances. The trainer is our own script on gsplat's library, not gsplat's example trainer, because the example pins a forked `pycolmap` that conflicts with the official one the COLMAP stage needs.

**Exhaustive matching by default.** On the first real scan, sequential matching registered 34% of frames in five fragments; exhaustive registered 73% in one model. Frame counts are small enough (a few hundred) that all pairs are affordable.

**Align to ARKit by fitting camera paths.** COLMAP's coordinates have arbitrary scale and orientation; ARKit measures in metres with gravity known. A similarity fit between the two paths (paired by time) gives both, and is applied to the model before training so view-dependent colour needs no rotation afterwards. Only positions are used, so the differing camera-axis conventions do not matter. Alternative: rotate the exported splat; rejected because spherical-harmonic colours would need rotating too.

**Final frame has up along negative Y.** Viewers assume COLMAP's convention, so ARKit's frame is rotated half a turn about X.

**Status as a single JSON file the job rewrites.** The app polls an API that returns it. The job records stage start and end times, so the app derives all timings and the queue time (from the video's upload time). Alternative: DynamoDB or Step Functions state; rejected as more infrastructure than the prototype needs.

**Upload by presigned URLs behind a small API with a shared key.** The app holds no cloud credentials. A per-user scheme (Cognito) is the proper answer and is deferred.

**Job image in two layers, built in CodeBuild.** A base layer (PyTorch, gsplat, COLMAP) is tagged by a hash of its dependency files and rebuilt rarely; a thin code layer is rebuilt on every change. Building in AWS avoids emulating amd64 on a laptop (which crashed one). Alternative: bake an AMI; deferred, and it composes with the layers.

**Spot GPU with a vCPU cap, retries only on instance loss.** Bounds cost; avoids paying repeatedly for a bad scan.

## Risks / Trade-offs

- [Training has not completed in the cloud yet] -> the dataset cache allows cheap retraining; first task after this change is to prove it.
- [Alignment unproven on real data] -> falls back to unaligned output; thresholds are starting guesses; summary records the figures.
- [Shared API key embedded in the app build] -> acceptable for the prototype only; per-user auth before real use.
- [~5 minutes before the job's code runs (instance launch and 6.5 GB image pull)] -> the timeline shows it honestly; options are a smaller image, lazy image loading, or a baked AMI.
- [A job that dies before writing status leaves stale or no status] -> add a rule on Batch job failure to write a failed status.
- [Uploads are foreground only] -> a native background upload session is future work.
- [Customer home videos and saved frames are kept indefinitely] -> deliberate while the pipeline is being tuned (retraining from saved results is the main workflow). Before real inspections, set a retention period with the security team: saved reconstructions already sit under `work/<id>/`, so one lifecycle rule covers them; input videos need a key layout change or tagged uploads first.
