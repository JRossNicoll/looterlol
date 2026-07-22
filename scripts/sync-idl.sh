#!/usr/bin/env bash
# Copies the Anchor-generated IDL into the SDK so the drift test can compare
# against it. Run after `anchor build`, in CI and locally.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/target/idl/ghost_links.json"
DST="$ROOT/packages/sdk/idl/ghost_links.json"
if [ ! -f "$SRC" ]; then
  echo "error: $SRC not found — run 'anchor build' first" >&2
  exit 1
fi
mkdir -p "$(dirname "$DST")"
cp "$SRC" "$DST"
echo "synced IDL → $DST"
