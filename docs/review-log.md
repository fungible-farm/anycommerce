# Review log

Findings from the adversarial reviews of `claude/project-thread-2cod8g` at `de1c28e`
(review council + code gauntlet, frontend sections). Each was checked again before it was fixed. A failing test came
first (cargo/proptest, vitest or Playwright), then the fix.

| # | Finding (source) | Verdict | Test that failed first | Fix |
|---|---|---|---|---|
| 1 | Demo never sends order email: no `worker` in `compose.demo.yaml` (council) | Confirmed. The backend sends mail only from `commercerack worker`; `scripts/e2e-backend.sh` also started only `serve`. | e2e *placing an order sends the confirmation email* (reads `.eml` files from `.e2e/mail`) | `worker` service → Mailpit; the native harness runs the worker with `CRK_SMTP_URL=file://.e2e/mail`; demo step 7 no longer hedges |
| 2 | No rate for the address shows "Free shipping", then checkout returns 422 (gauntlet F1) | Confirmed with the demo data: a non-US address (JP in the e2e) got `[]` and "Free shipping"; the backend preflight then returns 422 *no shipping rates for this address*. | cargo `no_rates_for_the_address_blocks_unless_the_shop_ships_free` + proptest invariant; vitest store; e2e JP → GB | `SelectRate.ships_free` (default false) → `no_shipping`; ShippingStep shows "We don't ship to this address", a *Change address* link and a disabled Continue; seed adds an International zone |
| 3 | Placed but unpaid order unreachable after reload or "Pay later" (council, gauntlet F2) | Confirmed. | vitest store (persist/clear) + OrderView (*Pay now*); e2e reload → banner → manual payment → banner gone | `crk.pendingOrder` {cartId, number} in localStorage until settled; "awaiting payment" bar on every page; `/checkout` with an empty cart goes to the order; OrderView *Pay now* (Stripe) |
| 4 | `cart_changed` never dispatched (gauntlet F3) | Confirmed, with one correction (see below). | vitest (dispatch / not outside checkout / not after an order / not on a failed edit); e2e edit qty from review, empty cart | Cart mutations call `checkout.cartChanged()`; `/checkout` re-enters at contact (prefilled) → re-quoted shipping |
| 5 | Discounts and gift cards missing from on-screen totals (council) | Confirmed: `CartTotals`/`OrderView` had no discount, gift card or due rows, and there was no UI to apply a code. | vitest api client, CartTotals/OrderView/PromoCodes; e2e WELCOME10 + gift card through cart → review → order | Discount / Gift cards / Due rows; order Discount / Paid / Due; `PromoCodes` on cart + review; seed WELCOME10 + a $20 gift card |
| 6 | Fixed demo owner password; `/admin` proxied by the storefront nginx (council) | Confirmed. The ports bind to 127.0.0.1, so the exposure was only possible if the port was published. | vitest `src/test/deploy.test.ts`: nginx must not reach `/admin`, `/docs`, `/openapi.json`; compose/docs/justfile carry no password; `scripts/demo-env.sh` generates once (0600) | `just demo` → `scripts/demo-env.sh` → `.env.demo` (gitignored, printed once); compose requires `CRK_OWNER_PASSWORD`; nginx proxies only `/storefront`, `/media`, `/webhooks`, `/healthz`; Scalar is on the API's own port (:8080/docs) |

## Corrections and limits (refuted or partly refuted)

- **#2, "have the backend tell the two cases apart".** This was not done here: the backend is out of scope for this
  branch. The storefront API still cannot tell "shop has no rates (ships free)" from "no rate for this address".
  The storefront therefore treats an empty quote as "we don't ship there", and a shop with no rates opts in with
  `VITE_SHOP_SHIPS_FREE=true` at build time. If the backend later adds a `ships_free` signal (for example
  `GET /carts/{id}/shipping_rates → {rates, ships_free}`), pass that value as `SelectRate.ships_free` and drop the flag.
- **#4, "the server cart's `shipping_rate` is now null" after any edit.** Partly refuted. The backend re-quotes
  the selected rate live (`crates/cart/src/lib.rs` `ship_and_tax`), so a flat rate survives a quantity change, and
  the review totals were already fresh because they come from the same Pinia cart. The stale state is real in two
  cases: when the edit crosses a weight or price band so that the rate no longer quotes, and when the cart is emptied.
  In both cases "Place order" returned 422. The fix covers every edit. Discount and gift card edits re-quote only
  when the chosen rate disappeared, so the review step is not reset for nothing.
- **#6, password.** The native e2e harness (`just e2e`, `just demo-native`) still bootstraps with the fixture's
  synthetic password. It runs on 127.0.0.1, and the Playwright admin calls need a known credential. Only the Docker
  demo, the one that might be published, generates its password.
- **Backend order-pending TTL and `commercerack bootstrap --if-missing`.** Both are now on the backend branch
  (`0104b0a` and later). The demo `setup` runs `bootstrap --if-missing` on the runtime image (round 2, F8).

## Found while fixing

- ShippingStep chose its default rate at mount, before the rates had loaded, so nothing was preselected and
  *Continue* without a click failed with "Choose a shipping method". It now preselects the cheapest rate once the
  rates arrive and shows a loading state (fixed with #2; covered by the e2e `toReview` helper).

## Round 2 (`fb80bef`, /mnt review round-2, anycommerce sections + F2)

| # | Finding | Verdict | Test that failed first | Fix |
|---|---|---|---|---|
| F7 | A `partially_paid` order (gift card covered part) lost the "awaiting payment" bar and "Pay now" | Confirmed: `OrderView` settled anything not `pending` and offered payment only for `pending`. | cargo unit + proptest `order::amount_due`; wasm-pack `order_amount_due_is_money_or_null`; vitest core + OrderView (*part-paid keeps the marker, "Pay $5.00 now"*); e2e part capture → "Partially paid", Due, bar still shown | Rust `order::amount_due` (mirrors the backend's `amount_due`: `open` + `pending`/`authorized`/`partially_paid` with `total − paid > 0`) → wasm `orderAmountDue` → `OrderView` drives the marker, the Pay button and "Payment processing" from it |
| F2 | nginx appended the client's `X-Forwarded-For` (`$proxy_add_x_forwarded_for`), so a trusting API rate-limited by a client-chosen key | Confirmed (nginx half; the backend half is on the backend branch). | vitest `deploy.test.ts`: XFF must be `$remote_addr`, X-Real-IP set; compose api has `CRK_TRUSTED_PROXY_HOPS: "1"` | nginx overwrites XFF with `$remote_addr`; demo api sets `CRK_TRUSTED_PROXY_HOPS=1` |
| F8 | Demo `setup` swallowed any `conflict` with `grep` | Confirmed. | vitest `deploy.test.ts`: setup uses `--if-missing`, no grep, no build stage | `bootstrap --if-missing` on the distroless runtime image (bootstrap migrates first); the build-stage shell workaround is gone |
| — | `cargo fmt --check` was not enforced | — | — | `just lint-rust` = fmt check + clippy `--all-targets` (native and wasm32); CI runs it |

- **F2.** Backend now reads only `CRK_TRUSTED_PROXY_HOPS` (old `CRK_TRUST_FORWARDED_FOR` removed; server refuses to start if set). Demo uses hops=1 behind nginx, which sends exactly one XFF entry. The API port (127.0.0.1:8080) is not behind nginx; with hops=1 a direct client could set XFF, so it is bound to loopback only.
- **F8, verification.** `docker compose build` could not fetch crates through this sandbox's TLS proxy, so the
  image was not built here. `commercerack bootstrap --if-missing` was run twice against a fresh database with the
  backend binary at `7e9291c` (same id, exit 0 both times; migrations ran inside bootstrap).

## Round 3 (`4ee4103`, /mnt review round-3, R3-4)

| # | Finding | Verdict | Test that failed first | Fix |
|---|---|---|---|---|
| R3-4 | An `authorized` (manual-capture) order kept the "awaiting payment" bar and a "Pay now" that the backend answers with 409 ("order already paid or authorized") until the merchant captures | Confirmed by code: `PAYABLE_STATUSES` included `authorized`; the round-2 test `authorized_is_still_payable` pinned it. | cargo unit `order::authorized_awaits_capture_not_payment` + proptest (authorized never due) failed; vitest *is null for an authorized (manual-capture) order* failed (`{amount_minor: 5000}` ≠ null) | `order::amount_due` pays only `pending`/`partially_paid`; for `authorized` it is `None`, so `OrderView` settles the bar, hides Pay and shows "Payment authorized" |

Verification: `cargo test` (wasm-api) 42 passed; `just lint-rust` clean; vitest 74/74; `vue-tsc -b` clean. Playwright e2e not run.
