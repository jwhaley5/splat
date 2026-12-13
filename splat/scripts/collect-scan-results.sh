#!/bin/sh
# Copies the small result files of recent scans from S3 into artifacts/scan-results/<time>/ (gitignored),
# with an index.md, so a session without AWS access can read them. Never downloads videos or splats.
# Usage: AWS_PROFILE=your-profile splat/scripts/collect-scan-results.sh [scan-id ...]
#   No ids: the newest $COUNT uploads (default 6).
set -eu
cd "$(dirname "$0")/../.."
: "${AWS_PROFILE:?set AWS_PROFILE, for example AWS_PROFILE=your-profile}"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-us-east-1}"
COUNT="${COUNT:-6}"
BUCKET=$(cd splat/infra && terraform output -raw bucket)
TABLE=$(cd splat/infra && terraform output -raw scan_table)
OUT="artifacts/scan-results/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT"

if [ $# -gt 0 ]; then
  IDS="$*"
else
  # The CLI pages through every object; newest uploads last after the sort.
  IDS=$(aws s3api list-objects-v2 --bucket "$BUCKET" --prefix scans/ \
    --query "sort_by(Contents[?ends_with(Key, '/input/scan.mov')], &LastModified)[].Key" --output text \
    | tr '\t' '\n' | grep . | tail -n "$COUNT" | cut -d/ -f2)
fi

fetch() { # s3 key, local file: copies it when it exists, silently skips when it does not
  aws s3 cp "s3://$BUCKET/$1" "$2" --only-show-errors 2>/dev/null || rm -f "$2"
}

for ID in $IDS; do
  D="$OUT/$ID"
  mkdir -p "$D/experiments"
  echo "$ID"
  fetch "scans/$ID/status.json" "$D/status.json"
  fetch "scans/$ID/output/summary.json" "$D/summary.json"
  fetch "scans/$ID/input/lens.json" "$D/lens.json"
  fetch "scans/$ID/output/preview.jpg" "$D/preview.jpg"
  if fetch "scans/$ID/input/poses.jsonl" "$D/poses.jsonl" && [ -f "$D/poses.jsonl" ]; then
    # Header and a sample line are enough to read the intrinsics; the full file can be megabytes.
    { head -n 3 "$D/poses.jsonl"; echo "lines: $(wc -l < "$D/poses.jsonl")"; } > "$D/poses-head.txt"
    rm "$D/poses.jsonl"
  fi
  aws s3 ls "s3://$BUCKET/scans/$ID/input/" > "$D/input-listing.txt" 2>/dev/null || true
  aws s3 cp "s3://$BUCKET/scans/$ID/experiments/" "$D/experiments/" --recursive --only-show-errors 2>/dev/null || true
  aws dynamodb get-item --table-name "$TABLE" --key "{\"scanId\":{\"S\":\"$ID\"}}" \
    --projection-expression "#n, createdAt, #s" --expression-attribute-names '{"#n":"name","#s":"state"}' \
    --output json > "$D/record.json" 2>/dev/null || rm -f "$D/record.json"
done

uv run --quiet --project splat/pipeline python splat/scripts/focal_experiment.py report $IDS > "$OUT/experiments-report.txt" 2>&1 || true

python3 - "$OUT" <<'EOF'
import json, sys
from pathlib import Path

out = Path(sys.argv[1])
def load(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return {}

fields = ("registered_ratio", "focal_prior_source", "focal_prior_px", "focal_final_px", "fov_final_deg",
          "mean_reprojection_error_px", "metric_scale", "align_rmse_m", "val_psnr", "gaussians", "total_seconds")
rows = ["| scan | name | state | lens | " + " | ".join(fields) + " |", "|" + " --- |" * (len(fields) + 4)]
for folder in sorted(p for p in out.iterdir() if p.is_dir()):
    record = load(folder / "record.json").get("Item", {})
    name = record.get("name", {}).get("S", "")
    status, summary, lens = load(folder / "status.json"), load(folder / "summary.json"), load(folder / "lens.json")
    state = status.get("state", "")
    if state == "failed":
        state += f": {status.get('message', '')}"
    lens_text = f"{lens.get('lens', '?')} {lens.get('horizontalFovDegrees', '')}" if lens else ("ARKit poses" if (folder / "poses-head.txt").exists() else "none")
    rows.append(f"| {folder.name} | {name} | {state} | {lens_text} | " + " | ".join(str(summary.get(f, "")) for f in fields) + " |")
(out / "index.md").write_text("# Scan results\n\n" + "\n".join(rows) + "\n\nSee experiments-report.txt for focal experiments.\n")
print((out / "index.md").read_text())
EOF
echo "Wrote $OUT"
