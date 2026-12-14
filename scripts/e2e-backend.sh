#!/usr/bin/env bash
# Build + fresh DB + migrate + bootstrap + serve (background) + seed the CommerceRack API for e2e.
# Env: BACKEND_DIR (../commercerack-backend), CRK_DATABASE_URL (postgres://postgres@127.0.0.1:5432/crk_e2e),
#      E2E_API_PORT (8080), E2E_FIXTURE (frontend-v3/e2e/fixtures/catalog.json). Synthetic data only.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
backend=$(cd "${BACKEND_DIR:-$root/../commercerack-backend}" && pwd)
export CRK_DATABASE_URL=${CRK_DATABASE_URL:-postgres://postgres@127.0.0.1:5432/crk_e2e}
port=${E2E_API_PORT:-8080}
export CRK_BIND=127.0.0.1:$port
fixture=${E2E_FIXTURE:-$root/frontend-v3/e2e/fixtures/catalog.json}
state=$root/.e2e
mkdir -p "$state"

"$root/scripts/e2e-backend-stop.sh" >/dev/null 2>&1 || true

echo "▶ build $backend"
(cd "$backend" && cargo build -q -p commercerack-server)
bin=${CARGO_TARGET_DIR:-$backend/target}/debug/commercerack-server

db=${CRK_DATABASE_URL##*/}; db=${db%%\?*}
admin_url=${CRK_DATABASE_URL%/*}/postgres
echo "▶ fresh database $db"
psql -q "$admin_url" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$db\" WITH (FORCE)" -c "CREATE DATABASE \"$db\""

fx() { node -p "JSON.parse(require('fs').readFileSync('$fixture','utf8')).$1"; }
echo "▶ migrate + bootstrap"
"$bin" migrate
CRK_OWNER_PASSWORD=$(fx owner.password) "$bin" bootstrap \
  --handle "$(fx shop.handle)" --name "$(fx shop.name)" --domain "$(fx shop.domain)" \
  --currency "$(fx shop.currency)" --owner-email "$(fx owner.email)" >/dev/null

echo "▶ serve on $CRK_BIND (log $state/backend.log)"
RUST_LOG=${RUST_LOG:-warn} nohup "$bin" serve >"$state/backend.log" 2>&1 &
echo $! >"$state/backend.pid"
for _ in $(seq 1 60); do curl -fs "http://127.0.0.1:$port/healthz" >/dev/null && break; sleep 0.5; done
curl -fs "http://127.0.0.1:$port/healthz" >/dev/null || { cat "$state/backend.log"; exit 1; }

echo "▶ seed $fixture"
(cd "$root/frontend-v3" && API_URL="http://127.0.0.1:$port" npx tsx e2e/seed.ts "$fixture")
echo "✓ backend ready on http://127.0.0.1:$port (stop: just e2e-backend-stop)"
