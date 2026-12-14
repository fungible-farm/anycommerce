#!/usr/bin/env bash
set -euo pipefail
pidf=$(cd "$(dirname "$0")/.." && pwd)/.e2e/backend.pid
[ -f "$pidf" ] || exit 0
kill "$(cat "$pidf")" 2>/dev/null || true
rm -f "$pidf"
