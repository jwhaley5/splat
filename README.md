# Splat Studio

iPhone scan in, Gaussian splat out. The phone records silent video (optionally
with ARKit poses), uploads it to S3, an AWS Batch GPU job turns it into a
`scene.ply`, and the app polls for the result. The web client signs in with the
same account, lists the scans, shows what the pipeline recorded about each one,
and opens a ready splat in SuperSplat.

- **Current state and next steps:** [docs/status-2026-12-06.md](docs/status-2026-12-06.md)
- **Design and decisions:** [docs/cloud-splat-pipeline-plan.md](docs/cloud-splat-pipeline-plan.md)
- **Backend details:** [splat/README.md](splat/README.md)
- **App details:** [app/README.md](app/README.md)

## Layout

| Path | What |
|---|---|
| `splat/pipeline/` | Job container: frame picking, COLMAP, gsplat training. Own `uv` project and Dockerfile. |
| `splat/infra/` | Terraform for S3, Batch, EventBridge, Lambda API, ECR and CodeBuild. |
| `splat/api/` | Lambda handler: presigned upload URLs and scan status. |
| `splat/scripts/` | `build-image.sh` (CodeBuild) and `view-splat.sh` (browser link for a finished scan). |
| `app/` | The iOS app (Nitro UI, bun, Xcode). Independent toolchain. |
| `web/` | Web client (Vite, React, TanStack Router, Tailwind, daisyUI): scan library, scan detail with downloads, Open in SuperSplat. Local only so far. |
| `scripts/reconstruct_scan.py` | Local video to COLMAP reconstruction (standalone `uv` script). |
| `openspec/` | Specs and the in-progress changes. |

## Example output

A scan from this pipeline, reconstructed with COLMAP + gsplat, cropped to the
table and published on SuperSplat. Click the preview to open the interactive
scene:

[![A wooden dining table with cream chairs, a fringed runner and a bowl of tulips, on a green and cream checkerboard floor](docs/images/dining-room-table.webp)](https://superspl.at/scene/dfc6df21)

## Backend

Configure your own AWS account and local environment files using the examples
in `splat/infra/envs/`. Review the plan before applying it:

```sh
export AWS_PROFILE=your-profile AWS_DEFAULT_REGION=us-east-1
cd splat/infra && terraform init -backend-config=envs/local.backend.hcl
terraform plan -var-file=envs/local.tfvars
terraform apply -var-file=envs/local.tfvars
cd .. && ./scripts/build-image.sh
```

Logs:

```sh
aws logs tail /aws/batch/splat-studio-pipeline --since 15m --format short
```

## App

```sh
cd app
bun install
bun run config:write   # writes the gitignored src/config.local.ts from Terraform output
bun run start          # then run ios/SplatStudio.xcodeproj on a physical iPhone
```

## Web

```sh
cd web
npm install
AWS_PROFILE=your-profile npm run config:write   # writes the gitignored .env.local from Terraform output
npm run dev                                     # http://localhost:5173
npm test                                        # design tokens in sync, unit tests
```

Sign in with Google using the same account as the phone. The library lists that
user's scans; each card opens a detail page at `/scans/<id>` with the pipeline's
figures, download links for the recording, poses and splat, and **Open in
SuperSplat** to view a ready splat in the browser. The page's origin must be in
`web_origins` in `splat/infra` — localhost is already allowed; any other host
must be added there and the API applied before sign-in and requests will work.

## View a finished splat

```sh
AWS_PROFILE=your-profile splat/scripts/view-splat.sh <scan-id> --open
```

This presigns `scans/<id>/output/scene.ply` and opens it in the
[SuperSplat editor](https://superspl.at/editor). Add `--download` to save the PLY
locally for `brush --with-viewer`. A ready scan's page in the web client offers
the same link as **Open in SuperSplat**.

## Local reconstruction

```sh
uv run scripts/reconstruct_scan.py path/to/scan.mov reconstructions/<name>
```

Requires `ffmpeg` and `ffprobe` on `PATH`. Writes `images/`, `sparse/0/`,
`sparse-points.ply` and `summary.json`.
