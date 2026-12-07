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

## Sign-in (Cognito + Google)

Sign-in is a Cognito user pool with Google as the identity provider (`infra/auth.tf`). The app talks only to Cognito. A pre-sign-up Lambda (`auth/pre_signup.py`) lets in only the emails in `invited_emails` (a Terraform variable, per account in `envs/<name>.tfvars`), and only when Google reports the address as verified. It runs the first time someone signs in; to lock out someone who already has an account, disable their user in the pool.

The Google OAuth client is created by hand in the Google Cloud console (Google has no API for it). The downloaded JSON holds the secret and lives at `.secrets/google-oauth-client.json` (gitignored); Terraform reads the secret from it, so it never appears in the shell or the repository. The client ID is not secret and is in the tfvars.

**Removing someone.** The invite check only runs when an account is first created, so deleting an address from `invited_emails` does not lock out someone who has already signed in. Disable them and end their sessions:

```sh
aws cognito-idp admin-disable-user --user-pool-id <pool id> --username <their username>
aws cognito-idp admin-user-global-sign-out --user-pool-id <pool id> --username <their username>
```

A token already issued keeps working for up to an hour (the access token lifetime).

**Moving to another AWS account: update Google too.**

1. Apply Terraform in the new account. The sign-in domain is `splat-studio-<account id>.auth.us-east-1.amazoncognito.com`.
2. In Google Cloud console, Google Auth Platform, Clients, open the Splat Studio client and make sure its Authorized redirect URIs include `https://<that domain>/oauth2/idpresponse`. The client was created with both the development (`000000000000`) and personal (`000000000000`) URIs. If the domain ever changes (a custom domain, a different prefix or region), add the new URI. Google can take minutes to hours to apply a change; a mismatch shows as `redirect_uri_mismatch`.
3. Set `invited_emails` in the new account's tfvars.
4. Run `bun run config:write` in `SplatStudio` to regenerate the app's sign-in settings.

## Changing the scan table

The scan table's key is `scanId`, so that registering an id is one atomic write. A change to a table's keys makes Terraform delete and recreate it, which loses every row. Take an on-demand backup first (`aws dynamodb create-backup`), and expect to run `claim_scans.py` again for scans whose names and renames you want to rebuild.

## Claiming scans from before accounts

Scans uploaded before sign-in existed have no owner, so no one can see them. Assign them once to your account (find your user id with `python3 splat/auth/try_sign_in.py`, the "User id (sub)" line):

```sh
export AWS_PROFILE=development
uv run --no-project --with boto3 python splat/auth/claim_scans.py --owner-sub <sub>          # list only
uv run --no-project --with boto3 python splat/auth/claim_scans.py --owner-sub <sub> --apply  # claim
```

It only creates rows where none exist, so running it twice, or after another user has claimed a scan, changes nothing. `--skip <scan id>` leaves a scan alone.

## Tuning

Job settings are environment variables on the job: `TARGET_FRAMES` (default 240), `TOTAL_STEPS` (Brush steps, default 15000), `MIN_REGISTERED_RATIO` (default 0.4). The job fails with a plain-language message when too few frames line up.

## Known limits

- Access is per user (Cognito). There is no shared key.
- Uploads happen in the foreground. A background upload session is future work.
- Output is a PLY. SPZ conversion and an in-app viewer are not built yet.
