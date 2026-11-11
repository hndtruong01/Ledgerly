#!/usr/bin/env bash
set -euo pipefail

rm -rf .next-verify t*dst
trap 'rm -rf .next-verify' EXIT

echo "=== Ledgerly Verification Suite ==="
echo "[1/3] Typecheck..."
bun run typecheck

echo "[2/3] Lint..."
bun run lint

echo "[3/3] Build..."
env -u NODE_ENV NEXT_BUILD_DIR=.next-verify bun run build

echo "=== All checks passed (typecheck, lint, build) ==="
