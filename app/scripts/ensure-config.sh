#!/bin/sh
# Gives typecheck a module to resolve when config.local.ts has not been generated yet, as in a fresh
# checkout. The copy carries placeholder values only; run `bun run config:write` for the real settings.
set -eu
cd "$(dirname "$0")/.."
if [ -f src/config.local.ts ]; then
    exit 0
fi
cp src/config.local.example.ts src/config.local.ts
echo "ensure-config: wrote placeholder src/config.local.ts (run 'bun run config:write' for real settings)" >&2
