# AnyCommerce storefront

Vue 3 storefront for the Rust [CommerceRack API](https://github.com/fungible-farm/commercerack-backend)
(`/storefront/api/v1`). Vue is the UI shell; domain logic lives in a Rust core compiled to wasm.

```
frontend-v3/   Vue 3 + Pinia + Vite (UI only) ── REST ──▶ CommerceRack API (Rust, Postgres)
  src/lib/core.ts ──▶ wasm-api/ (Rust → wasm): money, cart rules, address validation, checkout state machine
```

| Path | What |
|---|---|
| `wasm-api/` | Domain core: `Money` (i64 minor units, Intl-free formatting by ISO 4217 exponent), quantity rules, address/email validation (ISO 3166 countries, US/CA/AU regions, postal formats), checkout steps `cart → contact → shipping → payment → done`. Pure Rust + unit/proptest tests; thin `wasm` module (wasm_bindgen, JSON-compatible values). |
| `frontend-v3/` | Views (collections, product, search, cart, checkout, order confirmation), REST client (`src/api`), stores. Stripe Payment Element when `VITE_STRIPE_PUBLISHABLE_KEY` is set and the API serves `/payments/intents`. PayPal button (JS SDK v6) when `VITE_PAYPAL_CLIENT_ID` is set (`VITE_PAYPAL_ENV=live` for real money, else sandbox); either works without the other. Zitadel sign-in when `VITE_OIDC_ISSUER` + `VITE_OIDC_CLIENT_ID` are set ([docs/sso.md](docs/sso.md)). |
| `admin/` | Staff admin (`/admin/`): Vue + Nuxt UI, API client generated from the backend's OpenAPI document, Microsoft Entra sign-in. Plan and progress: [docs/admin-plan.md](docs/admin-plan.md). |
| `frontend-v3/e2e/` | Playwright scenarios + admin-API seed (`fixtures/catalog.json`: products, collection, US + international shipping zones, tax rate, discount code, gift card). |
| `compose.demo.yaml`, `deploy/`, `Dockerfile` | One-command demo; storefront image (wasm-pack → Vite → nginx proxying the API). |
| `docs/demo.md` | 5-minute demo script + Stripe test mode. |

## Develop

Needs Rust (+ `wasm32-unknown-unknown`, `wasm-pack`), Node 22, `just`.

```sh
just install          # cargo fetch, wasm target, wasm-pack, npm install
just build-wasm       # wasm-api → wasm-api/pkg (bundler target; Vite alias @wasm)
just dev              # Vite on :3000, proxies /storefront → $API_UPSTREAM (default :8080)
```

## Test

```sh
just test-wasm        # cargo test (unit + proptest) + wasm-pack test --node (wasm_bindgen boundary)
just test-admin       # admin app: vitest + vite build + vue-tsc
just test-frontend    # vitest (loads the real wasm) + vue-tsc + vite build
BACKEND_DIR=../commercerack-backend just e2e   # Postgres on 127.0.0.1:5432; fresh DB, seed, Playwright
```

CI (`.github/workflows/e2e.yml`) runs them against the backend commit pinned in `wasm-api/Cargo.toml` (`just backend-ref`).

## Demo

```sh
just demo             # Docker: postgres:17, mailpit, api, seed, storefront → http://localhost:8000
just demo-down
just demo-native      # without Docker (local Postgres)
```

See [docs/demo.md](docs/demo.md).

## License

MIT, see [license.txt](license.txt).
