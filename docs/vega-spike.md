# Fire TV Vega OS spike — path A (web storefront in the Vega WebView)

Plan reference: `fungible-farm/commercerack-backend` `docs/apple-advanced-commerce.md`, "Vega OS port options", Q24.
Branch: `claude/vega-spike`. Run 2026-12-25 on an Apple Silicon Mac (macOS, arm64).
Toolchain: Vega SDK 2.0.15159, Vega CLI 1.4.10, Vega Virtual Device (VVD) aarch64, `vegaWebview` template (React Native 0.83, `@amazon-devices/webview` 4.0.x).

**Question.** Can the existing Vue + Rust/wasm storefront ship on Fire TV as a Vega web app, meaning a React Native for Vega host with the Vega WebView? And can the page reach Amazon IAP through a JS bridge?

**Answer.**
- **Storefront:** yes. On the Virtual Device the storefront starts, its wasm core loads, and its routes render. The engine is Chromium 144, with wasm, SIMD and threads all supported.
- **Bridge:** messages pass between the page and the host app in both directions.
- **IAP:** not answered yet. On the Virtual Device, Amazon's IAP library aborts the app on its first real call. Testing IAP needs Amazon's App Tester, which isn't part of the SDK, plus test items from the Developer Portal.

## Findings

| Check | Result | Evidence |
|---|---|---|
| Vega WebView engine | **Chromium 144.0.7559.246.** UA `Mozilla/5.0 (Linux; Kepler 2.0; AQVV01P …; wv) … Chrome/144.0.7559.246`, brand `kepler_webview` 144 | VVD, `assets/probe.html` |
| WebAssembly | **Yes.** `instantiate` OK, `instantiateStreaming` present | VVD probe |
| wasm SIMD / threads | **Yes / yes** (`WebAssembly.validate` of a v128 module and a shared-memory module). `SharedArrayBuffer` is undefined because `file://` is not cross-origin isolated, so threads can't actually be used from `file://` | VVD probe |
| WebGL2 / WebGL1 | **Yes** (`WebGL 2.0 (OpenGL ES 3.0 Chromium)`) | VVD probe |
| IndexedDB, localStorage, service worker API, ES modules | **All present / OK** | VVD probe |
| `fetch()` of a packaged file (`file:///pkg/assets/probe.wasm`) | **Blocked** (`Failed to fetch`), same as desktop Chrome | VVD probe |
| Page → native bridge (`window.ReactNativeWebView.postMessage` → `onMessage`) | **Works** | VVD: probe JSON received by the host |
| Native → page (`injectJavaScript`) | **Works** | VVD: injected state reports and hash navigation |
| Storefront build, unchanged, from `file://` | **Fails.** Absolute `/assets/…` paths, module scripts with `crossorigin` (CORS blocks them from origin `null`), wasm loaded with `fetch()`, history-mode router | Desktop Chrome headless |
| Storefront `--mode vega` single file, from `file:///pkg/assets/storefront/index.html` | **Boots.** The wasm core loads, `#/` renders the shell, `#/cart` renders "Your cart is empty", and there are no JS errors | VVD: injected state report `mounted: true` |
| Storefront API calls | `http://` API base → `net::ERR_CLEARTEXT_NOT_PERMITTED`, so cleartext is refused (expected). Not tried yet: an https API base with CORS for origin `null` | VVD `onError` |
| IAP: `react-native-iap` 16.3.1 on Vega | `initConnection()` → `true`. Then `fetchProducts` **aborts the app (SIGABRT on the JS thread, inside `libkeplerscript-appstore-iap-lib.so`)** | VVD device log (`acr_core_dump`) |
| IAP: Amazon `PurchasingService.getUserData()` called directly | **Same abort.** So the failure is in Amazon's library or the platform without App Tester, not in `react-native-iap` | VVD device log |

## IAP details

- **Packages.**
  - `react-native-iap@16.3.1` has a Vega entry (`index.kepler.ts`).
  - It wraps `PurchasingService` from `@amazon-devices/keplerscript-appstore-iap-lib`.
  - Its peer range `~2.13.0` excludes `2.13.0-rn-83`, the build matching the template's RN 0.83, so `vega/app/.npmrc` sets `legacy-peer-deps`.
  - Its other optional peer, `@amazon-devices/package-manager-lib`, isn't on npm (404) and isn't needed for the build.
- **Manifest.**
  - `vega build` adds `/com.amazon.kepler.appstore_iap_lib_2@IAppstoreIapLib_12` to `needs` automatically.
  - Per [configure-app-tester](https://developer.amazon.com/docs/vega/2.0/configure-app-tester), `manifest.toml` also declares:
    - `needs.module` `/com.amazon.kepler.appstore.iap.purchase.core@IAppstoreIAPPurchaseCoreService`
    - `wants.service` `com.amazon.iap.tester.service`
    - `wants.module` `/com.amazonappstore.iap.tester@IIAPTesterUI`
  - With or without these entries the abort is the same. The VVD has `com.amazon.iap.core.*` installed but no App Tester.
- **Next step for IAP.** Install App Tester on the VVD: a `.vpkg` from the Amazon Developer Portal, which needs a developer login. Then push `amazon.sdktester.json` (test SKUs) to `/tmp/scratch/com.amazonappstore.iap.tester/` and rerun with `probe.html?autoiap=1`.
- **Docs to watch.**
  - The [IAP overview](https://developer.amazon.com/docs/vega/2.0/vega-iap-overview) says `purchase()` returns `NOT_SUPPORTED` "today".
  - Appstore DevTest needs IAP items submitted and live in the Developer Console.

## What changed in the storefront

These are opt-in. The default build is unchanged: 91/91 vitest pass, and `npm run build` still emits `/assets/…`.

- `vite build --mode vega` (`frontend-v3/.env.vega`):
  - sets `base: './'`
  - runs [`vite-plugin-singlefile`](https://github.com/richardtallent/vite-plugin-singlefile) (MIT, dev dependency), which inlines the JS and CSS into one `dist-vega/index.html` of 762.6 kB
  - inlines the `.wasm` as a `data:application/wasm;base64` URL, which `vite-plugin-wasm` instantiates directly
- `VITE_ROUTER=hash` switches to hash-mode history. `VITE_API_BASE` sets an absolute API base. Both are typed in `env.d.ts`.
- `vitest.config.ts` now calls the vite config function, since `vite.config.ts` became mode-aware.

## Vega host app (`vega/app`)

Generated with `vega project generate --template vegaWebview` and then adapted:

- `src/App.tsx`:
  - loads `SOURCE_URI` (from `src/source.ts`) in the Vega WebView
  - captures page errors before content loads
  - logs every page message on screen
  - forwards `iap.*` messages to `src/iap.ts` and injects `window.__iapResult(...)` back into the page
  - after load, injects a state reporter: mounted, visible text, errors
- `src/iap.ts`: `react-native-iap` `initConnection` / `fetchProducts` / `requestPurchase` (`request.google.skus`), plus a direct `PurchasingService.getUserData` used to isolate the abort.
- `src/source.ts`:
  - `SOURCE_URI`: probe, storefront, or an https URL
  - `REPORT_URL`: spike-only. The host POSTs each log line to `http://10.0.2.2:8787/report`, which reaches the Mac's loopback from the VVD. It's needed because neither `console` output nor `screenshooter` could be read back reliably. Set it to `''` to disable.
- `assets/probe.html`: the capability probe. `?autoiap=1` fires `iap.userData`, `iap.getProducts` and `iap.purchase` in turn; `?sku=` overrides the test SKU.

Just recipes (run `source ~/vega/env` first):

- `vega-web`: builds the single-file storefront into `vega/app/assets/storefront/`.
- `vega-check`: runs the probe and storefront from `file://` in desktop Chrome, as a stand-in.
- `vega-build`: `npm run build:app` in `vega/app`.
- `vega-run`: starts the VVD if it's down, then installs and launches the app.

To collect results, run a loopback HTTP listener on `127.0.0.1:8787` that appends POST bodies to a file. Any 20-line Python `http.server` will do.

## Go / no-go

- **Path A: GO for browsing, cart and checkout UI.**
  - On the VVD the Vega WebView is a current Chromium (144) with wasm, SIMD and WebGL2.
  - The `--mode vega` storefront starts from packaged files with its Rust core.
  - R1 (does the Vega browser run wasm?) is closed.
  - Path B (RN + Rust Turbo Module) is not needed for the storefront.
- **R2, API origin. Open.** Production needs either:
  - an https `VITE_API_BASE` with the backend allowing CORS for origin `null`, or
  - the storefront loaded from an https origin, which also gives OIDC and Stripe redirects a real origin.

  Cleartext http is refused.
- **R3, IAP. Blocked.**
  - The bridge itself works.
  - Amazon's IAP library aborts on the VVD without App Tester.
  - The docs say `purchase()` is `NOT_SUPPORTED` today.
  - This is the same on path B: IAP is an Amazon platform dependency, not a web-vs-native question.
- **Still needs a real Fire TV Stick 4K Select:**
  - performance of 762 kB of HTML plus the wasm core on device hardware
  - D-pad focus and spatial navigation through the Vue UI
  - IAP with App Tester or Live App Testing
