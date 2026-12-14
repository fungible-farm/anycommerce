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
- **Not done: the backend order-pending TTL and `commercerack bootstrap --if-missing`** (another branch). Neither was
  on `origin/claude/project-thread-2cod8g` (`83c0e06`) when this was verified, so the demo `setup` keeps its
  conflict-tolerant bootstrap. Until the TTL lands, unpaid orders still hold stock. The awaiting-payment bar (#3)
  makes them reachable, but they do not expire.

## Found while fixing

- ShippingStep chose its default rate at mount, before the rates had loaded, so nothing was preselected and
  *Continue* without a click failed with "Choose a shipping method". It now preselects the cheapest rate once the
  rates arrive and shows a loading state (fixed with #2; covered by the e2e `toReview` helper).
