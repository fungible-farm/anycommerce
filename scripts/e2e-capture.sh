#!/usr/bin/env bash
# Run the playwright suite through `rust-anything app capture` (proxy :8081 → API :8080) and save
# HTTP cases to $E2E_CAPTURE_DIR (.e2e/capture). Assumes `just e2e-backend` is up. Synthetic data only.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
out=${E2E_CAPTURE_DIR:-$root/.e2e/capture}
api=${E2E_API_PORT:-8080}; listen=${E2E_CAPTURE_PORT:-8081}
command -v rust-anything >/dev/null || { echo "rust-anything not installed (cargo install rust-anything --locked)"; exit 1; }
rm -rf "$out"
rust-anything app capture --upstream "127.0.0.1:$api" --listen "$listen" --out "$out" --save-cases >"$out.log" 2>&1 &
cap=$!
trap 'kill -TERM $cap 2>/dev/null; wait $cap 2>/dev/null || true; cat "$out.log" >&2' EXIT
for _ in $(seq 1 40); do grep -q "Capturing on" "$out.log" 2>/dev/null && break; kill -0 $cap 2>/dev/null || break; sleep 0.25; done
grep -q "Capturing on" "$out.log" || { echo "capture failed to start (port $listen busy?)"; exit 1; }
cd "$root/frontend-v3"
API_UPSTREAM="http://127.0.0.1:$listen" npx playwright test --trace off
