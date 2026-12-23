#!/bin/sh
# Builds the job image in CodeBuild as two layers:
#   base-<hash>  PyTorch, gsplat, COLMAP. Rebuilt only when pyproject.toml, uv.lock or Dockerfile.base change.
#   latest       our code on top of the base. Rebuilt on every run, in about a minute.
# Usage: AWS_PROFILE=... [IMAGE_TAG=tag] scripts/build-image.sh [--force-base]
# IMAGE_TAG (default latest, the tag scans run on) lets a new stack be pushed and tried without touching latest.
set -eu
cd "$(dirname "$0")/.."
BUCKET=$(cd infra && terraform output -raw bucket)
PROJECT=$(cd infra && terraform output -raw build_project)
REPO=$(cd infra && terraform output -raw ecr_repository_url)
REPO_NAME=${REPO##*/}
BASE_TAG="base-$(cat pipeline/pyproject.toml pipeline/uv.lock pipeline/Dockerfile.base | shasum -a 256 | cut -c1-12)"

ZIP=$(mktemp -d)/pipeline.zip
(cd pipeline && zip -qr "$ZIP" . -x '.venv/*' '*/__pycache__/*' '.pytest_cache/*')
aws s3 cp "$ZIP" "s3://$BUCKET/build/pipeline.zip" --only-show-errors

run_build() {
  BUILD=$(aws codebuild start-build --project-name "$PROJECT" \
    --environment-variables-override "name=TARGET,value=$1,type=PLAINTEXT" "name=BASE_TAG,value=$BASE_TAG,type=PLAINTEXT" \
    "name=IMAGE_TAG,value=${IMAGE_TAG:-latest},type=PLAINTEXT" \
    --query build.id --output text)
  echo "Started $1 build $BUILD"
  while :; do
    STATUS=$(aws codebuild batch-get-builds --ids "$BUILD" --query 'builds[0].[buildStatus,currentPhase]' --output text)
    echo "[$1] $STATUS"
    case "$STATUS" in
      SUCCEEDED*) return 0 ;;
      FAILED*|FAULT*|TIMED_OUT*|STOPPED*) return 1 ;;
    esac
    sleep 20
  done
}

HAVE_BASE=$(aws ecr describe-images --repository-name "$REPO_NAME" --image-ids "imageTag=$BASE_TAG" --query 'imageDetails[0].imageTags[0]' --output text 2>/dev/null || true)
if [ "${1:-}" = "--force-base" ] || [ "$HAVE_BASE" != "$BASE_TAG" ]; then
  echo "Building base image $BASE_TAG"
  run_build base
else
  echo "Base image $BASE_TAG already exists"
fi
run_build job
