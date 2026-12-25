#!/usr/bin/env bash
# Build + fresh DB + migrate + bootstrap + serve (background) + seed the CommerceRack API for e2e.
# Env: BACKEND_DIR (../backend), CRK_DATABASE_URL (postgres://postgres@127.0.0.1:5432/crk_e2e),
#      E2E_API_PORT (8080, else $PORT), E2E_FIXTURE (frontend-v3/e2e/fixtures/catalog.json),
#      E2E_STATE_DIR (.e2e), CRK_SMTP_URL (file://$E2E_STATE_DIR/mail: one .eml per message; the e2e
#      suite reads them). Also starts `commercerack worker` (outbox relay → order emails). Synthetic data only.
# --foreground: seed on a private port, then serve on E2E_API_PORT in the foreground
#               (for `rust-anything app replay --build`, which owns the server's lifecycle).
set -euo pipefail
fg=false; [ "${1:-}" = --foreground ] && fg=true
root=$(cd "$(dirname "$0")/.." && pwd)
backend=$(cd "${BACKEND_DIR:-$root/../backend}" && pwd)
export CRK_DATABASE_URL=${CRK_DATABASE_URL:-postgres://postgres@127.0.0.1:5432/crk_e2e}
port=${E2E_API_PORT:-${PORT:-8080}}
serve_port=$port; $fg && port=$((port + 1000))
export CRK_BIND=127.0.0.1:$port
fixture=${E2E_FIXTURE:-$root/frontend-v3/e2e/fixtures/catalog.json}
state=${E2E_STATE_DIR:-$root/.e2e}
mkdir -p "$state"

E2E_STATE_DIR=$state "$root/scripts/e2e-backend-stop.sh" >/dev/null 2>&1 || true

echo "▶ build $backend"
(cd "$backend" && cargo build -q -p commercerack-server) >&2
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

# staff SSO: the mock Entra issuer of admin/e2e (asked for its keys only when someone signs in)
export CRK_MEDIA_STORE=${CRK_MEDIA_STORE:-file://$state/media} # uploaded product images
export CRK_ENTRA_ISSUER=${CRK_ENTRA_ISSUER-http://localhost:${E2E_IDP_PORT:-9400}}
export CRK_ENTRA_AUDIENCES=${CRK_ENTRA_AUDIENCES-commercerack-admin}
echo "▶ serve on $CRK_BIND (log $state/backend.log)"
RUST_LOG=${RUST_LOG:-warn} nohup "$bin" serve >"$state/backend.log" 2>&1 &
echo $! >"$state/backend.pid"

export CRK_SMTP_URL=${CRK_SMTP_URL:-file://$state/mail}
case $CRK_SMTP_URL in file://*) rm -rf "${CRK_SMTP_URL#file://}"; mkdir -p "${CRK_SMTP_URL#file://}" ;; esac
echo "▶ worker → $CRK_SMTP_URL (log $state/worker.log)"
RUST_LOG=${RUST_LOG:-warn} nohup "$bin" worker >"$state/worker.log" 2>&1 &
echo $! >"$state/worker.pid"
for _ in $(seq 1 60); do curl -fs "http://127.0.0.1:$port/healthz" >/dev/null && break; sleep 0.5; done
curl -fs "http://127.0.0.1:$port/healthz" >/dev/null || { cat "$state/backend.log"; exit 1; }

echo "▶ seed $fixture"
(cd "$root/frontend-v3" && API_URL="http://127.0.0.1:$port" npx tsx e2e/seed.ts "$fixture")
if $fg; then
  E2E_STATE_DIR=$state "$root/scripts/e2e-backend-stop.sh"
  echo "▶ serve on 127.0.0.1:$serve_port (foreground)"
  CRK_BIND=127.0.0.1:$serve_port RUST_LOG=${RUST_LOG:-warn} exec "$bin" serve
fi
echo "✓ backend ready on http://127.0.0.1:$port (stop: just e2e-backend-stop)"
