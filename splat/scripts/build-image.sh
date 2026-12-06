#!/bin/sh
# Zips splat/pipeline, uploads it, and builds the job image in CodeBuild. Usage: AWS_PROFILE=... build-image.sh
set -eu
cd "$(dirname "$0")/.."
BUCKET=$(cd infra && terraform output -raw bucket)
PROJECT=$(cd infra && terraform output -raw build_project)
ZIP=$(mktemp -d)/pipeline.zip
(cd pipeline && zip -qr "$ZIP" . -x '.venv/*' '*/__pycache__/*' '.pytest_cache/*')
aws s3 cp "$ZIP" "s3://$BUCKET/build/pipeline.zip" --only-show-errors
BUILD=$(aws codebuild start-build --project-name "$PROJECT" --query build.id --output text)
echo "Started $BUILD"
while :; do
  STATUS=$(aws codebuild batch-get-builds --ids "$BUILD" --query 'builds[0].[buildStatus,currentPhase]' --output text)
  echo "$STATUS"
  case "$STATUS" in SUCCEEDED*|FAILED*|FAULT*|TIMED_OUT*|STOPPED*) break ;; esac
  sleep 20
done
