# Frontend architecture

Diagrams are Mermaid (GitHub and [kroki](https://kroki.io) render them).

## Components

```mermaid
flowchart TB
  subgraph browser
    vue[Vue 3 components<br/>ProductCard, CartDisplay] --> stores[Pinia stores<br/>product, cart]
    stores --> api[src/api ApiClient<br/>axios]
    stores -->|dynamic import @wasm| wasm[wasm-api<br/>DispatchQueue, ProductProcessor,<br/>CartManager, validation]
    api --> wasm
  end
  api -->|POST /jsonapi/ batch| proxy{dev: vite proxy :3000→:8080<br/>prod: nginx /jsonapi/ → backend:8080}
  proxy --> be[commercerack-backend<br/>JSONAPI.pm, 441 commands]
  legacy[legacy/ jQuery RIA<br/>model.js / controller.js] -.same API.-> be
```

## Build

```mermaid
flowchart LR
  rs[wasm-api/src] -->|wasm-pack --target bundler (PR #2)| pkg[wasm-api/pkg]
  pkg -->|alias @wasm| vite[vite build]
  vue[frontend-v3/src] --> vite --> dist[dist/] --> nginx[nginx:alpine image]
```

`@wasm` resolves to `../wasm-api/pkg` in `vite.config.ts`; the Dockerfile instead copies pkg into `node_modules/@wasm/`. Type-checking (`vue-tsc`) requires the same alias in `tsconfig.app.json` `paths`.

## Backend contract

The compat contract is what the **legacy** jQuery app (`legacy/model.js`, `legacy/extensions/admin/`) sends. ⚠️ `frontend-v3`'s envelope is a scaffold and is not yet verified wire-compatible; it MUST be tested against the legacy envelope before the backend router is frozen.

Request: `POST /jsonapi/` with an array of `{_cmd, _tag?, ...params}`. Response: matching array, correlated by `_tag` (`datapointer`).

Queues (ported from `legacy/model.js`):

| Queue | Semantics | Use |
|---|---|---|
| `Mutable` | batched, abortable | browsing, product/category loads |
| `Immutable` | serial, never aborted | cart mutations, checkout |
| `Passive` | fire-and-forget | tracking |

Commands called by `frontend-v3` today (all present in backend `lib/JSONAPI.pm`):

All wrappers live in `src/api/index.ts` (`ApiClient`):

| Command | Wrapper |
|---|---|
| `appProductGet` | `productGet(pid)` |
| `appCategoryList` | `categoryList(navcat?)` |
| `appPublicSearch` | `publicSearch(query)` |
| `appCartCreate` | `cartCreate()` |
| `cartDetail` | `cartDetail(cartId)` |
| `cartItemAppend` | `cartItemAppend(cartId, sku, qty)` |

Checkout (`cartOrderCreate`, payment) is not wired yet. Card data MUST be collected by Stripe Elements / Express Checkout (Google Pay, Apple Pay) in the browser; the backend receives only PaymentIntent / token ids.

## Legacy app

`legacy/` (jQuery 1.8.2, ≈18k LOC, TLC templates) plus root `app-*`, `app-admin/` assets remain the reference implementation and the only full admin UI. Port order SHOULD follow the critical path: product → cart → checkout → account → admin.
