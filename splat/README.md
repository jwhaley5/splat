# Splat pipeline

Video in S3, Gaussian splat out. Everything here is deployed with Terraform into one AWS account.

```
app  --presigned PUT-->  S3 scans/<id>/input/scan.mov
                              | EventBridge (Object Created)
                              v
                         AWS Batch (Spot GPU)  ->  container in pipeline/
                              1. sharp frames (ffmpeg + OpenCV)
                              2. COLMAP (pycolmap, exhaustive matching)
                              3. Brush training (Vulkan on the GPU)
                              v
                         S3 scans/<id>/output/scene.ply, summary.json, status.json
app  <--GET /scans/<id>--  API (Lambda) reads status.json, presigns the splat
```

| Folder | What |
|---|---|
| `infra/` | Terraform root module. `infra/backend` creates the state bucket once per account. |
| `pipeline/` | The job container (`uv` project, Dockerfile, tests). |
| `api/` | Lambda handler behind the HTTP API: presigned upload URLs and scan status. |

## Deploy to the development account

```sh
export AWS_PROFILE=development
cd splat/infra/backend && terraform init && terraform apply     # once
cd .. && terraform init -backend-config=envs/development.backend.hcl
terraform apply -var-file=envs/development.tfvars

# build and push the job image (amd64)
REPO=$(terraform output -raw ecr_repository_url)
aws ecr get-login-password | docker login --username AWS --password-stdin "${REPO%%/*}"
docker buildx build --platform linux/amd64 --provenance=false -t "${REPO}:latest" --push ../pipeline

# point the app at the API (writes SplatStudio/src/config.local.ts, which is gitignored)
cd ../../SplatStudio && bun run config:write
```

Another account is a new `envs/<name>.tfvars` and `envs/<name>.backend.hcl`.

## Tuning

Job settings are environment variables on the job: `TARGET_FRAMES` (default 240), `TOTAL_STEPS` (Brush steps, default 15000), `MIN_REGISTERED_RATIO` (default 0.4). The job fails with a plain-language message when too few frames line up.

## Known limits

- One shared API key (in Secrets Manager, copied into the app build). Replace with per-user auth before real use.
- Uploads happen in the foreground. A background upload session is future work.
- Output is a PLY. SPZ conversion and an in-app viewer are not built yet.
