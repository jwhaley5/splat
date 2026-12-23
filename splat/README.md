# Splat pipeline

Video in S3, Gaussian splat out. Everything here is deployed with Terraform into one AWS account.

```
app  --presigned PUT-->  S3 scans/<id>/input/scan.mov
                              | EventBridge (Object Created)
                              v
                         AWS Batch (Spot GPU)  ->  container in pipeline/
                              1. sharp frames (ffmpeg + OpenCV)
                              2. COLMAP (pycolmap, exhaustive matching)
                              3. gsplat training (CUDA on the GPU)
                              v
                         S3 scans/<id>/output/scene.ply, summary.json, status.json
app  <--GET /scans/<id>--  API (Lambda) reads status.json, presigns the splat
web  <--GET /scans, /scans/<id>/details--  the same API, with signed download links
```

| Folder | What |
|---|---|
| `infra/` | Terraform root module, with separate state-bucket bootstrap modules. |
| `pipeline/` | The job container (`uv` project, Dockerfile, tests). |
| `api/` | Lambda handler behind the HTTP API: presigned upload URLs and scan status. |

## Deploy to your account

Copy the examples in `infra/envs/` to ignored local configuration files and fill in your own account, OAuth client and invited users. Create and configure a state bucket using the bootstrap module appropriate for your account; keep its local Terraform state private and backed up. Then review the plan before applying it:

```sh
export AWS_PROFILE=your-profile
cd splat/infra
terraform init -backend-config=envs/local.backend.hcl
terraform plan -var-file=envs/local.tfvars
terraform apply -var-file=envs/local.tfvars

# build and push the job image (amd64)
REPO=$(terraform output -raw ecr_repository_url)
aws ecr get-login-password | docker login --username AWS --password-stdin "${REPO%%/*}"
docker buildx build --platform linux/amd64 --provenance=false -t "${REPO}:latest" --push ../pipeline

# point the app at the API (writes app/src/config.local.ts, which is gitignored)
cd ../../app && bun run config:write
```

Another account is a new `envs/<name>.tfvars` and `envs/<name>.backend.hcl`.

## Sign-in (Cognito + Google)

Sign-in is a Cognito user pool with Google as the identity provider (`infra/auth.tf`). The app talks only to Cognito. A pre-sign-up Lambda (`auth/pre_signup.py`) lets in only the emails in `invited_emails` (a Terraform variable, per account in `envs/<name>.tfvars`), and only when Google reports the address as verified. It runs the first time someone signs in; to lock out someone who already has an account, disable their user in the pool.

The Google OAuth client is created in the Google Cloud console. The downloaded JSON contains a client secret and lives at `.secrets/google-oauth-client.json` (gitignored). Terraform reads that secret, and its state and saved plans can contain sensitive values: restrict access and never commit them.

**Removing someone.** The invite check only runs when an account is first created, so deleting an address from `invited_emails` does not lock out someone who has already signed in. Disable them and end their sessions:

```sh
aws cognito-idp admin-disable-user --user-pool-id <pool id> --username <their username>
aws cognito-idp admin-user-global-sign-out --user-pool-id <pool id> --username <their username>
```

A token already issued keeps working for up to an hour (the access token lifetime).

**Moving to another AWS account: update Google too.**

1. Apply Terraform in the new account. The sign-in domain is `splat-studio-<account id>.auth.us-east-1.amazoncognito.com`.
2. In Google Cloud console, Google Auth Platform, Clients, open the Splat Studio client and make sure its Authorized redirect URIs include `https://<that domain>/oauth2/idpresponse`. If the domain changes, add the new URI. Google can take time to apply a change; a mismatch shows as `redirect_uri_mismatch`.
3. Set `invited_emails` in the new account's tfvars.
4. Run `bun run config:write` in `app` to regenerate the app's sign-in settings.

## Changing the scan table

The scan table's key is `scanId`, so that registering an id is one atomic write. A change to a table's keys makes Terraform delete and recreate it, which loses every row. Take an on-demand backup first (`aws dynamodb create-backup`), and expect to run `claim_scans.py` again for scans whose names and renames you want to rebuild.

## Claiming scans from before accounts

Scans uploaded before sign-in existed have no owner, so no one can see them. Assign them once to your account (find your user id with `python3 splat/auth/try_sign_in.py`, the "User id (sub)" line):

```sh
export AWS_PROFILE=your-profile
uv run --no-project --with boto3 python splat/auth/claim_scans.py --owner-sub <sub>          # list only
uv run --no-project --with boto3 python splat/auth/claim_scans.py --owner-sub <sub> --apply  # claim
```

It only creates rows where none exist, so running it twice, or after another user has claimed a scan, changes nothing. `--skip <scan id>` leaves a scan alone.

## Tuning

Job settings are environment variables on the job: `TARGET_FRAMES` (default 240), `TOTAL_STEPS` (training steps, default 15000), `MIN_REGISTERED_RATIO` (default 0.4). The job fails with a plain-language message when too few frames line up.

`FOCAL_PRIOR` (default `1`) starts COLMAP from the lens's real focal length instead of its guess of 1.2 x the image's long side, which only suits the 1x lens. The focal length comes from `input/lens.json`, which the app sends for Camera-source scans, or from the ARKit intrinsics in `input/poses.jsonl`. COLMAP still refines it. `0` turns it off. `summary.json` records `focal_prior_px`, `focal_final_px` and `fov_final_deg`.

To check whether the prior helps, run both ways on the same frames of real scans. Each experiment is one GPU job and leaves the scan untouched:

```sh
AWS_PROFILE=your-profile uv run --project splat/pipeline python splat/scripts/focal_experiment.py submit <scan id>... [--steps 5000] [--fov 106]
AWS_PROFILE=your-profile uv run --project splat/pipeline python splat/scripts/focal_experiment.py report
```

`--fov` supplies the lens for scans recorded before the app reported it. `--steps 0` compares COLMAP only, which is cheaper. The report compares the share of frames that lined up, the ARKit path error in metres (ARKit scans only) and the held-out PSNR of a short training run.

## Hill climbing the training settings

Training settings live in `splat_pipeline/config.py` (`TrainConfig`). Each can be set on a job with an environment variable of the same name in capitals, for example `GROW_GRAD2D=0.0004` or `OPACITY_REG=0.005`; the three older names `TRAIN_MAX_SIDE`, `MAX_GAUSSIANS` and `EARLY_STOP` still work.

`splat_pipeline.hillclimb` searches those settings automatically. Each trial trains a short splat per scan from the saved dataset (no COLMAP) and scores held-out PSNR plus 10 x SSIM, averaged over the scans. It first trains the defaults three times with different seeds: their mean is the score to beat and twice their spread is the margin a change must win by (at least 0.05). Then it tries every setting one step up and down, keeps a change as soon as it beats the best by that margin, and halves the step when a whole pass finds nothing. Held-out frames are always scored at 960 px, so trials that change the training size stay comparable. Afterwards it trains the defaults and the winner at full length on the first scan, to check that a gain from short runs holds.

```sh
AWS_PROFILE=your-profile uv run --project splat/pipeline python splat/scripts/hillclimb.py submit <run name> <scan id>,<scan id> [--steps 6000] [--budget-minutes 75] [--max-gaussians 2000000] [--repeats 3] [--seed 0]
AWS_PROFILE=your-profile uv run --project splat/pipeline python splat/scripts/hillclimb.py report <run name> [--log]
AWS_PROFILE=your-profile uv run --project splat/pipeline python splat/scripts/hillclimb.py export <run name>
```

State is saved to `work/hillclimb/<run>/state.json` after every training run; submitting the same run name with the same settings resumes it (different scans, steps, ceiling or seed are refused). The file is also the record of the run: the search rules, the setting bounds, GPU and library versions, each scan's view and point counts, a timestamped log of every step (`report --log`) and every trial with its pass, step size, score, PSNR, SSIM, Gaussians and time. `result.json` adds the baseline against the winner and why the search ended. A trial of 6,000 steps took about two minutes on one scan on a g5.2xlarge (`smoke-1` ran 38 in 75 minutes); with several scans each trial takes that long per scan, and the three noise runs come out of the same budget.

The first run is written up at `/writing/hill-climb` in the web client. `export` writes that record as numbers only (scans become "scan A", "scan B") to `web/src/writing/data/hillclimb-<run>.json`, which is the data for a `/writing` post. The steps from picking scans to the post, and what the post must and must not claim, are in `openspec/changes/hill-climb/`.

What it cannot tell you: held-out frames come from the same video, so the score measures fit to the camera path, not how the splat looks from elsewhere, and floaters seen only from off-path views do not lower it. Look at the winner in a viewer before adopting it. `--max-gaussians` bounds the file size the search may buy quality with.

## Known limits

- Access is per user (Cognito). There is no shared key.
- Uploads happen in the foreground. A background upload session is future work.
- Output is a PLY. SPZ conversion and an in-app viewer are not built yet.

## Dependency alerts

The job image pins `torch==2.4.1` on Python 3.10 because gsplat 1.5.3 ships prebuilt CUDA wheels only up to `pt24cu124` / `cp310`. On 2026-12-22 the 54 Dependabot alerts against `splat/pipeline/uv.lock` were dismissed as not used, each with its reason:

- **torch** (10, one critical): `torch.load` and checkpoint loading (the job trains from scratch and never loads a checkpoint), plus `torch.jit`, LSTM and RNN packing, and quantized ops, none of which the job calls. Fixes need torch 2.6 to 2.13; three alerts have no fix at all.
- **filelock** (44): a transitive dependency of torch. The bugs need an untrusted local user, and the job runs alone in a single-use Batch container. The fix (4.3.0 and later) needs Python 3.11.

Revisit when gsplat publishes wheels for a newer torch, or when building gsplat from source in `Dockerfile.base` is worth a base rebuild and a retraining comparison. Dismissed alerts reopen if a new advisory matches. Load nothing untrusted with `torch.load` until then.
