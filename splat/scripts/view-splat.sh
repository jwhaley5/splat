#!/bin/sh
# Prints (and optionally opens) a browser link for a finished scan's splat.
# Usage: AWS_PROFILE=development scripts/view-splat.sh <scan-id> [--open] [--download]
#   <scan-id>   e.g. 1000000000000-3d11fba9 or exp-c (see s3://<bucket>/scans/)
#   --open      open the link in the default browser (needs a WebGPU browser: recent Chrome, Edge or Safari)
#   --download  also save scene.ply to ~/Downloads/<scan-id>.ply (drag it into superspl.at/editor, or `brush --with-viewer`)
set -eu
ID=${1:?usage: view-splat.sh <scan-id> [--open] [--download]}
shift
cd "$(dirname "$0")/../infra"
BUCKET=$(terraform output -raw bucket)
KEY="scans/$ID/output/scene.ply"
URL=$(aws s3 presign "s3://$BUCKET/$KEY" --expires-in 86400)
# SuperSplat decodes `load` twice, so encode twice or the signature's %2B arrives as a space (S3 400).
ENCODED=$(python3 -c 'import sys, urllib.parse; q = lambda s: urllib.parse.quote(s, safe=""); print(q(q(sys.argv[1])))' "$URL")
LINK="https://superspl.at/editor?load=$ENCODED&filename=scene.ply"
echo "$LINK"
for arg in "$@"; do
  case "$arg" in
    --open) open "$LINK" ;;
    --download) aws s3 cp "s3://$BUCKET/$KEY" "$HOME/Downloads/$ID.ply" && echo "Saved $HOME/Downloads/$ID.ply" ;;
  esac
done
