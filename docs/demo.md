# 5-minute demo

Vue 3 storefront (UI shell) + Rust/wasm domain core (money, cart rules, address validation, checkout state machine)
on the Rust CommerceRack API. Synthetic data only (`frontend-v3/e2e/fixtures/catalog.json`).

## Start

```sh
git clone --recurse-submodules https://github.com/PromptExecution/ecommerce && cd ecommerce
just at <branch>   # only to try work that is not merged yet
just demo          # postgres:17 + mailpit + api + worker (migrate, bootstrap) + seed + storefront, prints URLs
just demo-down     # stop + drop the demo database and .env.demo (just demo-down keep: keep both)
```

| URL | What |
|---|---|
| http://localhost:8000 | storefront (nginx: Vite build, proxies only `/storefront`, `/media`, `/webhooks` → api) |
| http://localhost:8001/admin/ | staff admin (Vue; sign in with the login below) |
| http://localhost:8080/docs | Scalar API reference (admin + storefront), on the API's own port |
| http://localhost:8025 | Mailpit (all outgoing email) |
| http://localhost:8080 | API directly (admin API is not reachable through the storefront origin) |

Admin login (synthetic shop): shop `e2e`, `owner@e2e.test`, and a password `just demo` generates on first run
(`scripts/demo-env.sh`): printed once, kept in `.env.demo` (gitignored, mode 600). All ports bind to 127.0.0.1.

Behind a TLS-intercepting proxy, image builds need its CA: put a compose file that adds it to the `setup`,
`api`, `worker` and `storefront` builds in `DEMO_COMPOSE_OVERRIDE=/path/override.yaml just demo`.

Check the running demo end to end (the same Playwright suite, against the nginx image and Mailpit):
`set -a; . ./.env.demo; set +a; cd frontend-v3 && E2E_BASE_URL=http://localhost:8000 MAILPIT_URL=http://localhost:8025 npx playwright test`.

No Docker? `just demo-native` runs the same backend natively (`e2e-backend`: local Postgres on 127.0.0.1:5432)
and serves the build with `vite preview` on http://localhost:4173 (API docs on :8080/docs).

## Script (≈5 minutes)

1. **Browse** (30 s). Home → *Dog Gear*. One request (`GET /collections/dog-gear`) returns the collection and its
   products in admin-set order. Open *Treat Dispenser*, switch Small/Large: prices are integer minor units
   formatted by the Rust core (`$24.99`), no floats, no `Intl`.
2. **Search** (30 s). Search `rope` (title), `size` (description, Postgres full-text), `TD-L` (variant SKU).
3. **Cart rules in wasm** (45 s). On *Treat Dispenser / Large* enter 11 → "Only 10 available"; *Chew Rope / Blue*
   → "Sold out". These are rejected in the browser by Rust before any request; the API re-checks.
   Add 2 × *Chew Rope / Red*, change quantity in the cart, note subtotal/total.
   **Codes** (30 s): enter `nope` → the API's 422 reason next to the field; `welcome10` → *Discount WELCOME10*
   −10 % row, and shipping/tax are priced on the discounted subtotal (discount → shipping → tax).
4. **Checkout: contact + address** (60 s). *Checkout* → submit empty: every field error comes back at once from
   `validateAddress` (Rust). Enter `shopper@example.com`, Ada Lovelace, 1 Main St, Springfield, United States,
   Illinois, postal `6270` → "Postal code must look like 12345…"; fix to `62701`. Region names/codes and
   country codes are normalized (ISO 3166) before `PATCH /carts/{id}`.
5. **Shipping + tax** (45 s). Rates come from `GET /carts/{id}/shipping_rates` for the address: *Standard* $5.00
   (free over $100), *Express* $15.00. Pick Express → review shows shipping, *IL State Tax* 6.25 % on the
   subtotal (half-even), total. Open the cart from the header and change a quantity: the Rust state machine gets
   `cart_changed`, so *Checkout* goes back through contact (prefilled) and shipping, and rates are quoted again.
   Change the address to another US state: no IL tax line. Change the country to Japan: no zone covers it, so the step says *We don't ship to this address* and offers no way forward (the
   API would reject checkout with 422). The United Kingdom quotes the *International* zone ($25.00).
   On the review step, enter the gift card code `just demo` printed (seed: $20.00; on a kept volume nothing is reseeded, so issue
   one with `POST /admin/api/v1/gift_cards {"initial_minor": 2000}` in step 8's Scalar): *Gift cards* −$20.00 and
   *Due* rows; Total stays the order value.
6. **Place order** (30 s). *Place order* → `POST /carts/{id}/checkout` → confirmation at `/orders/{cartId}`
   (order number from 1001, lines, totals incl. *Discount*, gift card *Paid* and *Due*, *Payment pending* without
   Stripe; a gift card that covers everything makes the order *Paid*). Reload: the URL is stable
   (the cart id is the guest's capability). The cart badge is back to 0. Go home: a bar says *Order #1001 is
   awaiting payment* and links back to it (kept in `localStorage` until the order page sees it paid; with Stripe
   the order page offers *Pay now*, so "Pay later" or a reload mid-payment never strands the order).
7. **Order email** (15 s). Open Mailpit (http://localhost:8025): *Demo Pet Shop: order #1001 confirmed* is there. Checkout wrote an
   `order.created` event to the outbox in the same transaction; the `worker` service (`commercerack worker`)
   relayed it to the job queue and sent it over SMTP to Mailpit. Step 8's fulfill sends *shipped* the same way.
   (`just demo-native` writes the mails as `.eml` files to `.e2e/mail/` instead.)
8. **Admin API via Scalar** (60 s). http://localhost:8080/docs → `POST /admin/api/v1/auth/login`
   `{"shop":"e2e","email":"owner@e2e.test","password":"<from .env.demo>"}` → copy `token` → *Authorize*
   (Bearer). `GET /admin/api/v1/orders` shows the order; `POST /orders/{id}/transactions` records a manual
   payment (`financial_status` → `paid`), `POST /orders/{id}/fulfill` fulfills it; reload the confirmation page
   (the awaiting-payment bar is gone; Mailpit has *payment received* and *shipped*).
   `GET /shipping_zones`, `/tax_rates` show what the seed created.

## Stripe test mode (optional)

Needs a backend build with `commercerack-payments` mounted (routes `GET/POST /storefront/api/v1/payments/*`,
`POST /webhooks/stripe`; see the backend's `docs/payments.md`). Without keys, checkout ends at *Payment pending*.

1. Stripe Dashboard → *Test mode* → Developers → API keys: copy `pk_test_…` and `sk_test_…`.
2. Forward webhooks to the demo (prints a `whsec_…` signing secret):
   ```sh
   stripe login
   stripe listen --forward-to localhost:8000/webhooks/stripe
   ```
3. Restart with the keys (the publishable key is baked into the storefront build as
   `VITE_STRIPE_PUBLISHABLE_KEY`):
   ```sh
   export STRIPE_SECRET_KEY=sk_test_… STRIPE_PUBLISHABLE_KEY=pk_test_… STRIPE_WEBHOOK_SECRET=whsec_…
   just demo
   ```
4. Checkout as above; after *Place order* the Payment Element appears. Card `4242 4242 4242 4242`, any future
   expiry, any CVC, any postal code → *Pay now*. 3-D Secure: `4000 0027 6000 3184`; decline: `4000 0000 0000 0002`.
5. `stripe listen` shows `payment_intent.succeeded` → `[200]`; the confirmation page and
   `GET /admin/api/v1/orders/{id}` show `financial_status: paid`.

Never commit keys; use test-mode keys only.

## Admin script (≈5 minutes)

1. On the storefront, order 3 of one product. At the review step, enter the gift card code `just demo` printed: it
   pays part of the order, so there is money to refund without Stripe.
2. Open http://localhost:8001/admin/ and sign in (login above). *Orders* lists the new order; find it by email or SKU.
3. Open it. Under *Ship*, set the quantity to 1 with a carrier and tracking number: 1 of 3 is shipped, and Mailpit
   shows an email about part of the order.
4. Add a note and a tag. Both appear on the timeline with your name; the shopper's order page shows neither.
5. Under *Refund*, give some of the money back to the gift card, then try more than is left: it is refused.
6. Print the packing slip and the invoice. *Audit log* lists what you just did.
