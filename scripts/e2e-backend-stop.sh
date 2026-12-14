#!/usr/bin/env bash
set -euo pipefail
pidf=${E2E_STATE_DIR:-$(cd "$(dirname "$0")/.." && pwd)/.e2e}/backend.pid
[ -f "$pidf" ] || exit 0
kill "$(cat "$pidf")" 2>/dev/null || true
rm -f "$pidf"
