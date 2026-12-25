# Admin rebuild plan: Vue on the Rust API

Status: **all six phases approved by Sir on 2026-12-25**. All are merged and live on lma0.

The admin looks sparse because the current desk uses 5 of the backend's 56 admin endpoints. The backend already covers products, stock, discounts, gift cards, shipping and tax, but nothing shows them. This plan builds a full merchant admin in Vue in six phases (0 to 5), adds 47 endpoints where the backend falls short, and uses the legacy admin as the specification, not as code to convert.

## Decisions in this plan

| Topic | Choice | Why |
|---|---|---|
| Port or rebuild | Rebuild each screen. Take the features and rules from the legacy code, not the code itself | The legacy modules send Perl commands (`_cmd` macros) and build HTML with jQuery. Neither has an equivalent in the REST API |
| App | New Vite app `admin/` in this repo, served at `/admin/` | Shoppers never download admin code, and the registered Microsoft redirect (`/admin`) stays the same |
| Screens | [Nuxt UI 4](https://ui.nuxt.com/docs/getting-started/installation/vue) (MIT), used without Nuxt | It has the dashboard layout, tables, forms, editor and file upload. A test build with this repo's Vite 7 and vue-router 4 rendered in Chromium: 167 kB of JavaScript gzipped |
| Not PrimeVue | Version 5 needs a [license key](https://unpkg.com/primevue/LICENSE.md) and is free only below size limits | Version 4 is MIT, but it is the superseded major version |
| API client | Generated from the backend's `/openapi.json` (`openapi-typescript`, `openapi-fetch`) | A changed endpoint fails the type check instead of failing in the browser |
| Shared Rust/wasm | Business rules in Rust, compiled into both the server and the browser. Vue draws the screens | One copy of each rule. See "What moves into Rust/wasm" |
| Sign-in | Microsoft Entra only, on the existing `POST /auth/entra`. No Zitadel | Your decision for this store |

## Legacy inventory

The admin has 28,658 lines of JavaScript in 21 modules, plus 19,929 lines of HTML templates. Another 30,056 lines in `app-admin/resources` are third-party libraries (TinyMCE, Highcharts, jQuery plugins) and are not ported. Source: `git archive 809d34f^ legacy app-admin app-acreate app-domainlookup`.

| Module (`legacy/extensions/admin/`) | JS | HTML | What it does | Outcome |
|---|---:|---:|---|---|
| `extension.js` | 4,330 | 0 | App shell: login, tabs, dialogs, API calls, product finder | Replaced by libraries, phase 0 |
| `product_editor.js` | 4,021 | 2,744 | Product search and editor: variations, SKUs, images, stock, price schedules, eBay and Amazon tabs | Phase 2, without the marketplace tabs |
| `orders.js` | 2,615 | 1,008 | Order list with pools and filters, order editor, payments, tracking, invoices, bulk actions | Phase 1 |
| `customer.js` | 2,085 | 1,372 | Customers, addresses, notes, wallets, gift cards, reviews, campaigns, tickets, FAQ | Phases 3 and 4 in part |
| `config.js` | 1,926 | 3,945 | Setup: payments, shipping, tax, coupons, notifications, plugins, billing | Phase 3 in part |
| `marketplace.js` | 1,804 | 2,876 | eBay, Amazon, Buy.com, Sears and about 20 shopping and affiliate feeds | Dropped |
| `template_editor.js` | 1,792 | 297 | HTML editor for sites, eBay listings and campaigns | Dropped |
| `reports.js` | 1,555 | 807 | KPI graphs, sales and inventory reports, eBay reports | Phase 5, without eBay |
| `medialib.js` | 1,541 | 733 | Image folders, public files, CSV import and export | Images phase 2, CSV phase 5 |
| `wholesale.js` | 1,528 | 1,381 | Warehouses, suppliers, organizations, price schedules | Warehouses phase 2, rest later |
| `sites.js` | 947 | 675 | Domains, hosts, SSL keys, projects, rewrites | Domains only, phase 3 |
| `tools.js` | 898 | 1,035 | Bulk product "power tool", exports, private files, logs, raw API console | Bulk edit phase 2, exports phase 5 |
| `blast.js` | 692 | 500 | Email messages, macros, test sends | Order email templates, phase 3 |
| `support.js` | 656 | 277 | Tickets to the platform vendor, help pages | Dropped |
| `navcats.js` | 559 | 74 | Category tree and product lists | Phase 2, as collections |
| `batchjob.js` | 528 | 59 | Background job list, status, download | Phase 5 |
| `task.js` | 340 | 109 | Staff to-do list | Dropped |
| `launchpad.js` | 286 | 37 | Tile home page | Phase 0 shell, phase 5 dashboard |
| `user.js` | 247 | 82 | Staff accounts and roles | Phase 3 |
| `trainer.js` | 228 | 626 | Training videos | Dropped |
| `control_panel.js` | 80 | 9 | Empty stub | Dropped |

By size: 19,428 lines are rebuilt in whole or part, 4,330 are replaced by libraries, and 4,900 are dropped.

## Legacy features against the Rust API

"Ready" means the endpoint exists on backend PR 21's branch today.

| Area | Ready | Missing |
|---|---|---|
| Session | Entra and password login, logout, shop name | Who am I and my role; audit log (the `audit_log` table exists, nothing writes to it) |
| Orders | List by payment status or order status, read, cancel, ship the whole order, record an offline payment or refund | Search; filter by shipping status, date, customer or tag; ship part of an order with carrier; **refund a card through Stripe**; capture an authorized payment; notes and tags; correct address or email; show the billing address; resend an email |
| Products | List, search, create, edit, delete; variants; upload and delete images | Sort and filter by vendor, type or tag; totals; edit options after creation; image order and alt text; SEO title and description; duplicate; bulk edit |
| Collections | List, create, set products | Read, edit, delete; read a collection's products |
| Stock | Locations, levels per variant, adjustments with history | Stock list across variants with low-stock filter; edit or close a location |
| Discounts and gift cards | Complete | None for these screens |
| Shipping and tax | Zones, rates, tax rates: complete | None. Preview runs in the browser from the shared rules |
| Customers | List by email, read | Search by name; create, edit, erase; addresses; notes and tags; their orders |
| Settings | Shop name and currency (read only), create an API key | Edit the shop; domains; staff list; list and revoke API keys; email templates; payment setup status |
| Reports, CSV, jobs | None | All |

Two problems matter most:

- **Card refunds.** Staff can record a refund in the backend, but only the automatic cleanup job sends money back through Stripe.
- **Image size.** AWS caps a Lambda request at 6 MB, about 4.5 MB of image after encoding. The backend's own limit is 10 MB, so large photos would fail on the live store. Phase 2 uploads directly to storage instead.

## App structure

```mermaid
flowchart LR
  subgraph browser[Browser, /admin/]
    vue[Vue screens<br/>Nuxt UI] --> client[Generated API client]
    vue --> wasm[admin wasm]
  end
  subgraph backend[commercerack-backend]
    api[admin API] --> repos[commerce crates] --> pg[(Postgres)]
  end
  rules[commercerack-rules<br/>pure Rust] --> wasm
  rules --> repos
  entra[Microsoft Entra] --> vue
  client -->|/admin/api/v1| api
```

```
admin/
  src/api/          generated types, one client, error mapping
  src/auth/         Entra sign-in and role checks (moved from frontend-v3)
  src/layout/       sidebar, command search, shop header
  src/components/   MoneyInput, StatusBadge, ResourceTable, Timeline, AddressForm, ConfirmDialog
  src/features/     orders, products, collections, inventory, customers, promotions, settings, reports
  e2e/              Playwright against the real API
wasm-api/           thin wasm layer, shared by the storefront and the admin
```

Each feature folder owns its routes, screens and tests. Filters and paging live in the URL, so a view can be bookmarked. The storefront no longer has an `/admin` page.

### Publishing it

`just test-admin` builds `admin/dist` (settings: `VITE_SHOP_HANDLE`, `VITE_STAFF_SSO_ISSUER`, `VITE_STAFF_SSO_CLIENT_ID`, `VITE_STAFF_SSO_SCOPE`). The host serves it under `/admin/`, and must:

- answer `/admin` (the registered Microsoft redirect, with `?code&state`) with `admin/index.html` or a redirect to `/admin/` that keeps the query;
- answer unknown paths under `/admin/` with `admin/index.html`;
- forward `GET /admin/api/v1/me` and `GET /admin/api/v1/audit-log` besides the calls the desk already used;
- for phase 1, also forward `PATCH /admin/api/v1/orders/{id}` and `POST /admin/api/v1/orders/{id}/` `cancel`, `notes`, `fulfillments`, `refunds`, `capture`, `emails`;
- for phase 2, also forward the product, collection, stock and location calls under `/admin/api/v1/`: `products`
  (with `bulk`, `facets`, and per product `duplicate`, `options`, `variants`, `media`), `variants`, `collections`,
  `inventory`, `locations`; and allow browser `PUT` uploads from the store's address in the media bucket's CORS rules,
  with keys under `uploads/` expiring after a day;
- for phase 3, also forward `PATCH /admin/api/v1/shop` and, under `/admin/api/v1/`: `staff`, `api-keys`, `domains`,
  `email-templates`, `payment-providers`, `shipping_zones`, `shipping_rates`, `tax_rates`, `discount_codes`, `gift_cards`;
- for phase 4, also forward the calls under `/admin/api/v1/customers` (with `addresses` and `notes`);
- for phase 5, also forward, under `/admin/api/v1/`: `reports` (`sales`, `products`, `stock`, `discounts`), `exports/{dataset}`
  and `imports` (with `{id}` and `{id}/run`), and let request bodies of 4 MB through.

⚠️ A store that rebuilds its storefront from this version without also publishing `admin/dist` loses its orders desk.

### What moves into Rust/wasm

A new crate, `commercerack-rules`, in the backend repo holds the rules that already have no database code. The storefront and admin wasm use it at a pinned commit. This removes a real duplicate: today `wasm-api` carries its own copies of the money and amount-due rules.

| Rule | Backend source | Used in the admin for |
|---|---|---|
| Money parse, format, arithmetic | `core/money` | Every price field |
| Order state changes | `order/state` | Showing only the actions the server will accept |
| Variant generation and checks | `catalog/variants` | Building the size and color grid as you type |
| Shipping quote, tax, discount, totals | `shipping`, `tax`, `discount`, `cart/pricing` | "What would this customer pay?" previews in setup |
| Address and email checks | `core/address`, `core/email` | Order and customer forms |
| CSV row checks | New | The same errors before upload and on the server |

Tested: the money, address, order state, shipping, tax, discount and stock allocation code compiles to wasm today. It needed only a `uuid` feature flag and separating the database modules. Tables, dialogs, sign-in and network calls stay in Vue. The server still decides; the browser copy only gives faster feedback.

## Phases

Each phase is one backend PR and one frontend PR. Tests are written first. A phase is done when its Playwright tests pass in CI against the real Rust API and Postgres, with an accessibility check on every new screen.

### Phase 0: Shell and sign-in

- Build: `admin/` app, sidebar, role-aware menu, generated client, `commercerack-rules`, audit log writes; move the orders desk in unchanged.
- New endpoints (2): `GET /me`, `GET /audit-log`.
- Accept when:
  - Sign-in through a test Entra issuer lands on orders; an account with no role is refused.
  - Staff do not see owner actions, and the API refuses them if called directly.
  - Marking an order shipped still works and appears in the audit log with the person's name.
  - The storefront bundle contains no admin code.

### Phase 1: Orders

- Build: searchable list with saved filters, order page with timeline, partial shipping, refunds, notes, tags (replacing the 10 legacy pools), bulk ship and tag, printable invoice and packing slip.
- New endpoints (6): `PATCH /orders/{id}`, and `POST /orders/{id}/` `notes`, `fulfillments`, `refunds`, `capture`, `emails`. More filters on `GET /orders`.
- Accept when:
  - An order is found by number, email or SKU.
  - Shipping 1 of 3 items shows "partially fulfilled"; shipping the rest completes it.
  - A partial card refund reaches Stripe test mode once, even if the button is pressed twice, and optionally restocks.
  - Refunding more than was paid is refused.
  - 25 selected orders can be shipped together, and any failures are listed by order.

### Phase 2: Products, collections and stock

- Build: product list and editor, variant grid, image upload with ordering, SEO fields, duplicate, bulk edit of price, status and tags, collections, stock by location with history.
- New endpoints (11): image order and alt text, options, duplicate, bulk edit, read/edit/delete a collection, a collection's products, edit/delete a location, stock list. Also direct-to-storage upload.
- Accept when:
  - A product with 2 sizes and 3 colors creates 6 variants, and appears on the storefront when published.
  - Reordering images changes the storefront's main image.
  - An 8 MB photo uploads.
  - A bulk price change shows a preview, then changes exactly the selected products.
  - A stock correction shows who, when and why.

### Phase 3: Settings and promotions

- Build: shop details (name, time zone, contact), shipping zones and rates, tax, discounts, gift cards, email templates with preview, staff, API keys, domains, payment status.
- New endpoints (12): edit shop; list/add/remove domains; list staff and end their sessions; list and revoke API keys; read/save/preview email templates; payment status.
- Accept when:
  - A new shipping rate's preview matches the storefront checkout to the cent.
  - A discount code created here works at checkout and stops at its limit.
  - A revoked API key stops working on its next request.
  - An edited email template is used for the next order.
- Staff roles are changed in Entra, not here. This screen shows them.

### Phase 4: Customers

- Build: search, profile with orders and total spent, edit, addresses, notes, tags, marketing consent, erase personal data.
- New endpoints (7): create, edit, erase; add/edit/delete an address; add a note.
- Accept when:
  - A customer is found by part of a name, and their page lists their orders.
  - Erasing a customer removes personal data but keeps order totals.

### Phase 5: Dashboard, reports and CSV

- Build: home dashboard, sales, product, stock and discount reports, CSV import and export for products, stock, customers and orders, list of imports.
- New endpoints (9): four reports, export a page of rows, check an import, run an import, list imports, read an import.
- Changed while building: an export is read page by page and put together in the browser, not stored as a job. No file with customer data stays on the server. An import is a job: it continues in the background worker when the page is closed.
- Accept when:
  - Report totals equal the sum of the test orders, including refunds, in the shop's time zone.
  - An export imported again changes nothing.
  - A file with 3 bad rows lists all 3 and imports nothing until you confirm.
  - A 10,000-row import finishes across Lambda worker passes without losing or repeating rows.

## Effort

These are estimates, not measurements. Hours are my working time, including CI runs and review fixes, and exclude waiting for merges.

| Phase | Size | Hours |
|---|---|---:|
| 0 Shell and sign-in | Medium | 2–3 |
| 1 Orders | Large | 3–4 |
| 2 Products, collections, stock | Large | 3–4 |
| 3 Settings and promotions | Medium | 2–3 |
| 4 Customers | Small | 1–2 |
| 5 Dashboard, reports, CSV | Large | 3–4 |
| Total | | 14–20 |

## Risks

| Risk | Level | Handling |
|---|---|---|
| 🚩 More of the admin API becomes reachable from the internet | High | The store's edge publishes only listed calls. Each phase adds only its own. Role checks stay on the server, and every write is audited |
| Refunds move real money | High | Idempotency keys, a row lock, Stripe test mode in CI, owner or admin role only |
| Base work is not merged: backend PR 21 and anycommerce PR 8 | Medium | Build on those branches until you merge them |
| Browser and server rules drift apart | Medium | One crate, pinned commit, same test cases run natively and in wasm |
| Lambda limits on uploads, imports and database connections | Medium | Direct uploads; jobs split into resumable batches |
| Scope grows back toward the legacy admin | Medium | Anything not listed here needs your approval first |

## Dropped

| Dropped | Reason |
|---|---|
| Buy.com | [Took its last orders on 2020-09-15](https://www.digitalcommerce360.com/?p=976204), as Rakuten's US marketplace |
| Amazon feeds | Built on Amazon MWS, which the Selling Partner API replaced. An Amazon channel would be new work |
| eBay launch profiles and templates | Tied to the Perl listing engine and HTML listing templates. An eBay channel would be new work |
| Google Shopping, Nextag, PriceGrabber, TheFind, Shopzilla, Become, Pronto, Smarter, Wishpot, Dijipop and similar feeds | The feed senders were Perl and are gone. Google's older [Content API was sunset on 2026-08-18](https://developers.google.com/shopping-content/guides/sunset). I did not check each smaller site |
| Direct UPS, FedEx and USPS rates | Perl integrations; [USPS Web Tools was retired on 2026-01-25](https://www.usps.com/business/web-tools-apis/welcome.htm). Zone and rate tables stay. Live rates would come from a shipping aggregator |
| Authorize.net, PayPal, LinkPoint, eChecks, Google Checkout, saved wallets | Stripe is the payment provider |
| Site builder, template editor, app hosting, SSL keys, rewrites | The storefront is a separate Vue app |
| Tickets, FAQ, CRM | Customer support belongs to windyux |
| Vendor support, billing, training, staff tasks, account signup, domain registration | Services of the old hosting platform |

## Later, not part of this approval

Staff-created orders, wholesale price lists and organizations, suppliers and purchase orders, email campaigns, product reviews, a Google Merchant feed, live shipping rates.

## Progress

Updated when each phase lands.

| Phase | Status | Backend PR | Frontend PR | Acceptance tests |
|---|---|---|---|---|
| Plan | Approved 2026-12-25 | | [10](https://github.com/fungible-farm/anycommerce/pull/10) | |
| 0 Shell and sign-in | Merged and live on lma0, 2026-12-25 | [22](https://github.com/fungible-farm/commercerack-backend/pull/22) | [10](https://github.com/fungible-farm/anycommerce/pull/10) | 4 of 4 |
| 1 Orders | Merged and live on lma0, 2026-12-25 | [23](https://github.com/fungible-farm/commercerack-backend/pull/23) | [11](https://github.com/fungible-farm/anycommerce/pull/11) | 5 of 5 (card refund against a stand-in for Stripe, not Stripe test mode) |
| 2 Products, collections, stock | Merged and live on lma0, 2026-12-25 | [24](https://github.com/fungible-farm/commercerack-backend/pull/24) | [12](https://github.com/fungible-farm/anycommerce/pull/12) | 5 of 5 (direct upload on the live bucket checked with its credentials, not yet through the admin) |
| 3 Settings and promotions | Merged and live on lma0, 2026-12-25 | [25](https://github.com/fungible-farm/commercerack-backend/pull/25) | [13](https://github.com/fungible-farm/anycommerce/pull/13) | 4 of 4 |
| 4 Customers | Merged and live on lma0, 2026-12-25 | [26](https://github.com/fungible-farm/commercerack-backend/pull/26) | [14](https://github.com/fungible-farm/anycommerce/pull/14) | 2 of 2 |
| 5 Dashboard, reports, CSV | Merged and live on lma0, 2026-12-25 | [27](https://github.com/fungible-farm/commercerack-backend/pull/27) | [15](https://github.com/fungible-farm/anycommerce/pull/15) | 4 of 4 |
