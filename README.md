# Splat Studio

Scan a room with your iPhone and get back a 3D Gaussian splat. The phone records
video, optionally with ARKit camera poses, and uploads it to S3. A GPU job on AWS
Batch turns the upload into a `scene.ply`, and the app shows each pipeline stage
as it runs. A web client signs in with the same account, lists your scans, shows
what the pipeline recorded about each one, and opens finished splats in
SuperSplat.

[![A wooden dining table with cream chairs, a fringed runner and a bowl of tulips, on a green and cream checkerboard floor](docs/images/dining-room-table.webp)](https://superspl.at/scene/dfc6df21)

*A scan from this pipeline, reconstructed with COLMAP and gsplat, then cropped to
the table. Click the image to open the interactive scene on SuperSplat.*

## How it works

1. **Capture (iOS).** One capture screen records a scan with ARKit, or with the
   plain camera. When recording stops, the app uploads the video and poses to S3
   using presigned URLs from a Lambda API.
2. **Trigger.** The upload lands in S3, and EventBridge submits an AWS Batch job
   on Spot GPU instances.
3. **Reconstruct.** The job keeps the sharpest frame in each window, runs COLMAP
   on the GPU, and aligns the result to ARKit's poses so the scene comes out at
   real-world scale with gravity pointing down.
4. **Train.** A custom gsplat trainer produces the splat and scores it against
   held-out views.
5. **Report.** At each stage the job writes a `status.json`. The app polls it to
   show a live timeline, and the web client shows the stats and download links.

More detail:

- [Design and decisions](docs/cloud-splat-pipeline-plan.md)
- [Backend](splat/README.md)
- [iOS app](app/README.md)

## Tech

| Area | Stack |
|---|---|
| iOS app | Nitro UI, Bun, Xcode, ARKit |
| Web client | Vite, React, TanStack Router, Tailwind, daisyUI |
| Pipeline | Python, COLMAP (pycolmap CUDA), gsplat, PyTorch, `uv` |
| Infrastructure | Terraform: S3, AWS Batch (Spot GPU), EventBridge, Lambda and HTTP API, ECR, CodeBuild |
| Specs | OpenSpec |

## Layout

| Path | What |
|---|---|
| `splat/pipeline/` | Job container: frame picking, COLMAP, alignment, gsplat training. Its own `uv` project and Dockerfile. |
| `splat/infra/` | Terraform for S3, Batch, EventBridge, Lambda API, ECR and CodeBuild. |
| `splat/api/` | Lambda handler for presigned upload URLs and scan status. |
| `splat/scripts/` | `build-image.sh` (CodeBuild) and `view-splat.sh` (browser link for a finished scan). |
| `app/` | The iOS app. Has its own toolchain. |
| `web/` | Web client: scan library, scan detail with downloads, Open in SuperSplat. |
| `scripts/reconstruct_scan.py` | Turns a local video into a COLMAP reconstruction (standalone `uv` script). |
| `openspec/` | Behavior specs. |

## Running it

### Backend

Copy the examples in `splat/infra/envs/` to set up your own AWS account and
local environment files. Review the plan before you apply it:

```sh
export AWS_PROFILE=your-profile AWS_DEFAULT_REGION=us-east-1
cd splat/infra && terraform init -backend-config=envs/local.backend.hcl
terraform plan -var-file=envs/local.tfvars
terraform apply -var-file=envs/local.tfvars
cd .. && ./scripts/build-image.sh
```

Tail the job logs:

```sh
aws logs tail /aws/batch/splat-studio-pipeline --since 15m --format short
```

### iOS app

```sh
cd app
bun install
bun run config:write   # writes the gitignored src/config.local.ts from Terraform output
bun run start          # then run ios/SplatStudio.xcodeproj on a physical iPhone
```

### Web client

```sh
cd web
npm install
AWS_PROFILE=your-profile npm run config:write   # writes the gitignored .env.local from Terraform output
npm run dev                                     # http://localhost:5173
npm test                                        # checks design tokens are in sync, runs unit tests
```

Sign in with Google using the same account as the phone. The library lists that
user's scans. Each card opens a detail page at `/scans/<id>` with the pipeline's
stats, download links for the recording, poses and splat, and **Open in
SuperSplat** for scans that are ready. The page's origin must be listed in
`web_origins` in `splat/infra`. Localhost is already allowed. For any other host,
add it there and apply the change before sign-in and API requests will work.

### View a finished splat

```sh
AWS_PROFILE=your-profile splat/scripts/view-splat.sh <scan-id> --open
```

This creates a presigned URL for `scans/<id>/output/scene.ply` and opens it in
the [SuperSplat editor](https://superspl.at/editor). Add `--download` to save the
PLY locally for `brush --with-viewer`.

### Local reconstruction

```sh
uv run scripts/reconstruct_scan.py path/to/scan.mov reconstructions/<name>
```

Needs `ffmpeg` and `ffprobe` on `PATH`. Writes `images/`, `sparse/0/`,
`sparse-points.ply` and `summary.json`.

## License

[MIT](LICENSE)
