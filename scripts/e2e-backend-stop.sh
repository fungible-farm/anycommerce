#!/usr/bin/env bash
# Stop the background API + worker started by e2e-backend.sh.
set -euo pipefail
state=${E2E_STATE_DIR:-$(cd "$(dirname "$0")/.." && pwd)/.e2e}
for name in backend worker; do
  pidf=$state/$name.pid
  [ -f "$pidf" ] || continue
  kill "$(cat "$pidf")" 2>/dev/null || true
  rm -f "$pidf"
done
