# AnyCommerce Vue3 + Rust/WASM Build System
# Using b00t methodology

# Default recipe - show available commands
default:
    @just --list

# Install all dependencies
install: install-wasm install-frontend

# Install Rust/WASM dependencies
install-wasm:
    @echo "📦 Installing Rust/WASM dependencies..."
    cd wasm-api && cargo fetch
    @which wasm-pack || cargo install wasm-pack --locked
    @rustup target list --installed | grep -q wasm32-unknown-unknown || rustup target add wasm32-unknown-unknown

# Install frontend dependencies
install-frontend:
    @echo "📦 Installing frontend dependencies..."
    cd frontend-v3 && npm install

# Build the Rust domain core for vite-plugin-wasm (frontend-v3 imports @wasm → wasm-api/pkg)
build-wasm:
    cd wasm-api && wasm-pack build --target bundler --release --out-dir pkg

# Build frontend
build-frontend: build-wasm
    @echo "⚡ Building Vue3 frontend..."
    cd frontend-v3 && npm run build

# Build everything
build: build-wasm build-frontend
    @echo "✅ Build complete!"

# Rust domain core: unit + proptest natively, then the wasm_bindgen boundary under node
test-wasm:
    cd wasm-api && cargo test && wasm-pack test --node

# vitest (loads the real wasm core) + type-check/build
test-frontend: build-wasm
    cd frontend-v3 && ([ -d node_modules ] || npm ci) && npm test && npm run build
    # shoppers never download admin code
    ! grep -rlE 'admin/api|staff-token' frontend-v3/dist

# staff admin app: vitest + build + type-check
test-admin: build-wasm
    cd admin && ([ -d node_modules ] || npm ci) && npm test && npm run build

# dev server for the admin on :3001/admin/ (proxies /admin/api → $API_UPSTREAM, default :8080)
dev-admin:
    cd admin && npm run dev

# regenerate admin/src/api/schema.d.ts from the backend's OpenAPI document
admin-api-types:
    #!/usr/bin/env bash
    set -euo pipefail
    spec=$(mktemp); trap 'rm -f "$spec"' EXIT
    (cd "${BACKEND_DIR:-{{justfile_directory()}}/../commercerack-backend}" && cargo run -q -p commercerack-server -- openapi) >"$spec"
    cd admin && ([ -d node_modules ] || npm ci) && npx openapi-typescript "$spec" -o src/api/schema.d.ts

# backend commit this repo is built and tested against: the rules crate pinned in wasm-api/Cargo.toml
backend-ref:
    @sed -n 's/^commercerack-rules = .*rev = "\([0-9a-f]*\)".*/\1/p' wasm-api/Cargo.toml

# ---- e2e: Vue storefront against the Rust API (fungible-farm/commercerack-backend) ----
# BACKEND_DIR: backend checkout; CRK_DATABASE_URL: Postgres (db is dropped + recreated)

# build + fresh DB + migrate + bootstrap + seed + serve backend on :8080 (background)
[group('e2e')]
e2e-backend:
    cd frontend-v3 && ([ -d node_modules ] || npm ci)
    BACKEND_DIR="${BACKEND_DIR:-{{justfile_directory()}}/../commercerack-backend}" scripts/e2e-backend.sh

# stop the background backend started by e2e-backend
[group('e2e')]
e2e-backend-stop:
    scripts/e2e-backend-stop.sh

# playwright chromium + OS deps (CI; locally browsers are usually preinstalled)
[group('e2e')]
e2e-browsers:
    cd frontend-v3 && ([ -d node_modules ] || npm ci) && npx playwright install --with-deps chromium

# full e2e: backend up → build app → playwright → backend down
[group('e2e')]
e2e: build-wasm e2e-backend
    #!/usr/bin/env bash
    set -euo pipefail
    trap 'just e2e-backend-stop' EXIT
    (cd frontend-v3 && npm run build && npx playwright test --trace off)
    just admin-api-types && git diff --exit-code admin/src/api/schema.d.ts
    just e2e-admin

# admin e2e only; needs a running e2e-backend (sign-in goes through a mock Entra issuer)
[group('e2e')]
e2e-admin:
    cd admin && ([ -d node_modules ] || npm ci) && npx playwright test --trace off

# optional: e2e through `rust-anything app capture`, then replay the cases on a fresh backend
[group('e2e')]
e2e-verify: build-wasm e2e-backend
    #!/usr/bin/env bash
    set -euo pipefail
    trap 'just e2e-backend-stop' EXIT
    (cd frontend-v3 && npm run build)
    scripts/e2e-capture.sh
    just e2e-backend-stop
    BACKEND_DIR="${BACKEND_DIR:-{{justfile_directory()}}/../commercerack-backend}" scripts/e2e-replay.sh

# Run frontend in development mode
dev:
    @echo "🚀 Starting development server..."
    @echo "Proxy: /storefront → ${API_UPSTREAM:-http://localhost:8080} (just e2e-backend)"
    cd frontend-v3 && npm run dev

# Build and run Docker container
docker-build:
    @echo "🐳 Building Docker image..."
    docker build -t anycommerce-v3:latest .

# Smoke-test the image: container stays up, /health, html/js/wasm content types.
# `api` mapped to loopback: nginx resolves a static proxy_pass host at boot and exits if it can't.
docker-smoke: docker-build
    #!/usr/bin/env bash
    set -euo pipefail
    docker rm -f anycommerce-smoke >/dev/null 2>&1 || true
    trap 'docker rm -f anycommerce-smoke >/dev/null' EXIT
    docker run -d -p 18080:80 --add-host api:127.0.0.1 --name anycommerce-smoke anycommerce-v3:latest >/dev/null
    for i in $(seq 1 30); do curl -fs http://127.0.0.1:18080/health >/dev/null && break; sleep 1; done
    docker ps -q --filter name=anycommerce-smoke | grep -q . || { docker logs anycommerce-smoke; echo "FAIL container exited"; exit 1; }
    ct() { curl -fsI "http://127.0.0.1:18080$1" | tr -d '\r' | awk -F': ' 'tolower($1)=="content-type"{print $2}'; }
    js=$(docker exec anycommerce-smoke sh -c 'ls /usr/share/nginx/html/assets/*.js | head -1 | xargs basename')
    wasm=$(docker exec anycommerce-smoke sh -c 'ls /usr/share/nginx/html/assets/*.wasm | head -1 | xargs basename')
    # the admin image of the demo: /admin/ serves the app, also on deep links; storefront image has none of it
    docker build -q -t anycommerce-admin:smoke --target admin . >/dev/null
    docker rm -f anycommerce-admin-smoke >/dev/null 2>&1 || true
    trap 'docker rm -f anycommerce-smoke anycommerce-admin-smoke >/dev/null' EXIT
    docker run -d -p 18081:80 --add-host api:127.0.0.1 --name anycommerce-admin-smoke anycommerce-admin:smoke >/dev/null
    for i in $(seq 1 30); do curl -fs http://127.0.0.1:18081/admin/ >/dev/null && break; sleep 1; done
    for p in /admin/ /admin/orders/x; do
      curl -fs "http://127.0.0.1:18081$p" | grep -q '/admin/assets/' && echo "PASS admin $p" || { docker logs anycommerce-admin-smoke; echo "FAIL admin $p"; exit 1; }
    done
    curl -fs http://127.0.0.1:18080/health >/dev/null && echo "PASS /health" || { docker logs anycommerce-smoke; echo "FAIL /health"; exit 1; }
    ct / | grep -q text/html && echo "PASS / text/html" || { echo "FAIL / text/html"; exit 1; }
    ct "/assets/$js" | grep -q javascript && echo "PASS $js javascript" || { echo "FAIL $js javascript"; exit 1; }
    ct "/assets/$wasm" | grep -q application/wasm && echo "PASS $wasm application/wasm" || { echo "FAIL $wasm application/wasm"; exit 1; }

# 🤓 CI entrypoints: .github/workflows/ci.yml runs exactly these; keep local == CI
ci-rust: lint-rust test-wasm

ci-frontend: test-frontend

ci-admin: test-admin

ci-docker: docker-smoke

# Run Docker container
docker-run: docker-build
    @echo "🐳 Running Docker container..."
    docker run -d -p 8000:80 -e API_UPSTREAM="${API_UPSTREAM:-http://host.docker.internal:8080}" --add-host host.docker.internal:host-gateway --name anycommerce-v3 anycommerce-v3:latest
    @echo "✅ Container running at http://localhost:8000"

# Stop Docker container
docker-stop:
    @echo "🛑 Stopping Docker container..."
    docker stop anycommerce-v3 || true
    docker rm anycommerce-v3 || true

# Clean build artifacts
clean:
    @echo "🧹 Cleaning build artifacts..."
    cd wasm-api && cargo clean
    cd frontend-v3 && rm -rf dist node_modules
    @echo "✅ Clean complete!"

# Format Rust code
fmt-rust:
    @echo "🎨 Formatting Rust code..."
    cd wasm-api && cargo fmt

# Format frontend code
fmt-frontend:
    @echo "🎨 Formatting frontend code..."
    cd frontend-v3 && npm run format || npx prettier --write "src/**/*.{ts,vue,js}"

# Lint Rust code: rustfmt check + clippy on lib, tests and the wasm boundary (CI: `just lint-rust`)
lint-rust:
    cd wasm-api && cargo fmt --check
    cd wasm-api && cargo clippy --all-targets -- -D warnings
    cd wasm-api && cargo clippy --all-targets --target wasm32-unknown-unknown -- -D warnings

# Run all checks
check: test-wasm lint-rust
    @echo "✅ All checks passed!"

# Full rebuild from scratch
rebuild: clean install build
    @echo "✅ Rebuild complete!"

# Deploy to production (customize for your deployment)
deploy: build docker-build
    @echo "🚀 Deploying to production..."
    @echo "⚠️  Customize this recipe for your deployment target"

# Show WASM package info
wasm-info:
    @echo "📦 WASM Package Info:"
    @ls -lh wasm-api/pkg/*.wasm || echo "WASM not built yet. Run: just build-wasm"

# Show project structure
tree:
    @echo "📂 Project Structure:"
    tree -L 3 -I 'node_modules|target|dist|pkg'

# Generate documentation
docs:
    @echo "📚 Generating documentation..."
    cd wasm-api && cargo doc --no-deps --open

# b00t integration - Learn about project
[group('b00t')]
learn-project:
    @echo "🥾 AnyCommerce Project Overview"
    @echo ""
    @echo "Technology Stack:"
    @echo "  • Frontend: Vue 3 + TypeScript + Vite"
    @echo "  • Domain core: Rust → WebAssembly (wasm-api)"
    @echo "  • State Management: Pinia"
    @echo "  • Containerization: Docker + nginx"
    @echo ""
    @echo "Key Directories:"
    @echo "  • frontend-v3/    - Vue3 frontend application"
    @echo "  • wasm-api/       - Rust domain core (money, cart, address, checkout)"
    @echo "  • .b00t/          - b00t methodology tools"
    @echo ""
    @echo "Quick Start:"
    @echo "  just install      - Install all dependencies"
    @echo "  just build        - Build WASM + frontend"
    @echo "  just dev          - Run development server"
    @echo "  just docker-run   - Build and run in Docker"

# b00t integration - Check environment
[group('b00t')]
check-env:
    @echo "🔍 Checking development environment..."
    @echo ""
    @echo "Rust toolchain:"
    @rustc --version || echo "❌ Rust not installed"
    @cargo --version || echo "❌ Cargo not installed"
    @echo ""
    @echo "Node.js:"
    @node --version || echo "❌ Node.js not installed"
    @npm --version || echo "❌ npm not installed"
    @echo ""
    @echo "WASM tools:"
    @wasm-pack --version || echo "❌ wasm-pack not installed (run: cargo install wasm-pack)"
    @echo ""
    @echo "Container tools:"
    @docker --version || echo "❌ Docker not installed"

# Development workflow - quick iteration
[group('dev')]
watch-wasm:
    @echo "👀 Watching WASM for changes..."
    watchexec -w wasm-api/src -e rs 'just build-wasm'

# Generate performance report
[group('dev')]
perf-report:
    @echo "📊 Generating performance report..."
    @echo "WASM binary size:"
    @ls -lh wasm-api/pkg/*.wasm 2>/dev/null || echo "Build WASM first"
    @echo ""
    @echo "Frontend bundle size:"
    @du -sh frontend-v3/dist 2>/dev/null || echo "Build frontend first"

# Initialize project from scratch (first-time setup)
init: install build
    @echo "🎉 Project initialized successfully!"
    @echo ""
    @echo "Next steps:"
    @echo "  1. Read README.md"
    @echo "  2. Start development: just dev"
    @echo "  3. Or run in Docker: just docker-run"

# ---- demo: Postgres 17 + Mailpit + Rust API + seeded catalog + storefront (compose.demo.yaml) ----

# one command: build + start everything, wait for the seed, print URLs
# BACKEND_DIR: backend checkout; DEMO_COMPOSE_OVERRIDE: optional extra compose file (e.g. proxy CA for builds)
[group('demo')]
demo:
    #!/usr/bin/env bash
    set -euo pipefail
    export BACKEND_DIR="${BACKEND_DIR:-{{justfile_directory()}}/../commercerack-backend}"
    [ -f "$BACKEND_DIR/Dockerfile" ] || { echo "backend checkout not found at $BACKEND_DIR (set BACKEND_DIR)"; exit 1; }
    scripts/demo-env.sh .env.demo
    set -a; . ./.env.demo; set +a
    dc() { docker compose -f compose.demo.yaml ${DEMO_COMPOSE_OVERRIDE:+-f "$DEMO_COMPOSE_OVERRIDE"} "$@"; }
    dc up -d --build
    dc wait seed >/dev/null || { dc logs setup api seed; exit 1; }
    dc logs --no-log-prefix seed | tail -n 1
    port="${DEMO_PORT:-8000}"
    echo ""
    echo "  storefront   http://localhost:$port"
    echo "  admin        http://localhost:${ADMIN_PORT:-8001}/admin/   (shop e2e · owner@e2e.test · password in .env.demo)"
    echo "  API docs     http://localhost:${API_PORT:-8080}/docs"
    echo "  mailpit      http://localhost:${MAILPIT_PORT:-8025}"
    echo "  script       docs/demo.md · stop: just demo-down"

# stop the demo and drop its database + .env.demo (`just demo-down keep` keeps both)
[group('demo')]
demo-down DATA="drop":
    CRK_OWNER_PASSWORD=unused docker compose -f compose.demo.yaml down --remove-orphans {{ if DATA == "keep" { "" } else { "--volumes" } }}
    {{ if DATA == "keep" { "" } else { "rm -f .env.demo" } }}

# same demo without Docker: native backend + worker (e2e-backend) + vite preview on :4173
[group('demo')]
demo-native: build-wasm e2e-backend
    cd frontend-v3 && npm run build && echo "storefront http://localhost:4173 · API docs http://localhost:8080/docs · order emails .e2e/mail/*.eml" && npx vite preview --host 127.0.0.1 --port 4173
