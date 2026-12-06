# Proposal

## Why

Scans recorded in Splat Studio only exist as video on the phone. The goal of the product is a Gaussian splat the user can look at, so a finished scan must be turned into one without manual steps, and the user must be able to see how far along it is. This builds on the existing capture work (see `scan-capture`).

## What Changes

- The capture screen becomes one screen with a Photo | Scan switch and, for scans, an ARKit | Camera switch. The separate camera screen and its menu entry are removed.
- ARKit scans save a per-frame camera pose file next to the video.
- A finished scan uploads itself to the cloud. The app holds no cloud credentials; it asks a small API for time-limited upload links.
- A cloud job (AWS Batch, GPU Spot) is started by the upload. It picks sharp frames, reconstructs camera positions with COLMAP, aligns the result to the phone's real-world poses, trains a Gaussian splat with gsplat, and writes the splat and a status record.
- The app shows each scan's cloud state in the scan list and a per-stage timeline with timings on the review screen, and offers the finished splat for viewing and download.
- The scan list is redesigned: tappable cards with one status chip.
- Infrastructure is defined in Terraform for the development account and parameterised so another account is a new variables file. The job image is built in AWS (CodeBuild) as a heavy base layer and a thin code layer.

## Capabilities

### New Capabilities
- `scan-upload`: automatic upload of finished scans through presigned links, including the API's authentication and the upload states the app tracks.
- `scan-processing`: the cloud job that turns an uploaded scan into a Gaussian splat, its quality gates, outputs, failure handling and the status record it publishes.
- `scan-alignment`: placing a reconstruction in real-world scale and orientation using ARKit camera poses.
- `scan-cloud-status`: how the app presents a scan's cloud state, stage timings and finished splat.

### Modified Capabilities
- `scan-capture`: one capture screen with a source choice; ARKit pose recording; relaxes "do not claim tracking" so an ARKit scan may be described as pose-tracked.
- `photo-capture`: photos are taken from the same capture screen's Photo mode.

## Impact

- App (`SplatStudio/`): capture screen, scan recorder, scan store (migration 3: cloud state columns), review and list screens, native Camera module (upload and open-URL methods).
- New backend under `splat/`: Terraform (`infra/`), job container (`pipeline/`), API Lambda (`api/`).
- AWS resources in the development account: S3, ECR, Batch, EventBridge, Lambda and API Gateway, Secrets Manager, CodeBuild, CloudWatch.
- Cost: roughly $0.40 to $0.90 per scan at current Spot prices; compute is capped by a vCPU limit.
- Out of scope: in-app splat viewer, push notifications, per-user authentication, background uploads, SPZ export, scan deletion.
