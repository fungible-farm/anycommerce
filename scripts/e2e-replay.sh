#!/usr/bin/env bash
# Replay captured HTTP cases against a FRESH backend (new DB, migrate, bootstrap, seed) started by
# rust-anything itself. Normalizes uuids + timestamps. Cases whose request carries a server-generated
# id (cart id in path, variant id in body) cannot be rebound by rust-anything, so they are set aside
# into skipped/ and listed, not silently dropped.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
cap=${E2E_CAPTURE_DIR:-$root/.e2e/capture}
cases=$cap/rust/app-cases
[ -d "$cases/http" ] || { echo "no capture at $cases (run: just e2e-capture)"; exit 1; }
mkdir -p "$cases/skipped"
uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
for t in "$cases"/http/*.toml; do
  if sed -n '/^\[request\]/,/^\[request.headers\]/p' "$t" | grep -Eq "$uuid"; then
    n=$(basename "$t" .toml); echo "skip $n: $(grep -m1 '^path' "$t")"
    mv "$cases/http/$n".* "$cases/skipped/"
  fi
done
node -e '
  const fs = require("fs"), p = process.argv[1], c = JSON.parse(fs.readFileSync(p, "utf8"));
  const kept = new Set(fs.readdirSync(require("path").dirname(p) + "/http").map((f) => f.split(".")[0]));
  c.normalize = ["timestamps", "uuids"];
  c.http = { ...(c.http || {}), ready_request: "GET /healthz", ready_secs: 300 };
  c.recorded = (c.recorded || []).filter((n) => kept.has(n));
  fs.writeFileSync(p, JSON.stringify(c, null, 2));
' "$cases/rust-anything.json"
export CRK_DATABASE_URL=${E2E_REPLAY_DATABASE_URL:-postgres://postgres@127.0.0.1:5432/crk_replay}
export E2E_STATE_DIR=$root/.e2e/replay
unset E2E_API_PORT # replay hands the port in via $PORT
rust-anything app replay "$cap" --timeout 300 --build "$root/scripts/e2e-backend.sh --foreground"
