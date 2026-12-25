# Fire TV Vega OS spike — path A (web storefront in the Vega WebView)

Plan reference: `fungible-farm/commercerack-backend` `docs/apple-advanced-commerce.md`, "Vega OS port options", Q24.
Branch: `claude/vega-spike`. Started 2026-12-25 on an Apple Silicon Mac (macOS, arm64).

**Question.** Can the existing Vue + Rust/wasm storefront ship on Fire TV as a Vega web app, meaning a React Native for Vega host with the Vega WebView? And can the page reach Amazon IAP through a JS bridge?

**Status.** Part 1 (what can be checked without Amazon's SDK) is done. Part 2 (Vega SDK, Virtual Device, IAP) waits for the owner's approval to install the SDK on the Mac. Nothing in this branch has run on Vega yet.

## Findings

| Check | Result | Evidence |
|---|---|---|
| Vega WebView engine | Chromium per Amazon docs; **version not documented** | [overview-of-webview](https://developer.amazon.com/docs/vega/2.0/overview-of-webview). `assets/probe.html` reports the UA/Chromium version once it runs on the Virtual Device |
| WebAssembly in the Vega WebView | **Not documented.** Untested on Vega | Probe checks `instantiate`, SIMD, threads |
| Unsupported in the Vega WebView (docs) | geolocation, file up/download, WebGPU, `window.open`, popups other than `alert()`/`<select>` | same page. The storefront uses none of these, except that the Stripe and OIDC redirect flows need checking |
| Storefront build, unchanged, from `file://` | **Fails.** Absolute `/assets/…` paths, module scripts with `crossorigin` (CORS blocks them from origin `null`), wasm loaded with `fetch()` (blocked on `file://`), history-mode router | Desktop Chrome 159 headless, `just vega-check` before the change |
| Storefront `--mode vega` single file, from `file://` | **Boots.** The wasm core loads (inlined as a `data:` URL), and hash routes `#/`, `#/cart`, `#/search` render | Desktop Chrome 159 headless, `just vega-check`. 745 KiB HTML |
| Storefront API calls from `file://` | **Fail** until `VITE_API_BASE` is set to an absolute https URL. The backend then has to answer CORS for origin `null` | Chrome: `file:///storefront/api/v1/collections` blocked |
| IAP from the page | **Not tested** (no SDK yet). The bridge is drafted in `vega/spike/App.tsx` | — |
| IAP on Vega (docs) | `@amazon-devices/keplerscript-appstore-iap-lib ~2.13.0`. The IAP overview says `purchase()` returns `NOT_SUPPORTED` "today". Testing needs App Tester / Appstore DevTest; Live App Testing needs Developer Console items | [vega-iap-overview](https://developer.amazon.com/docs/vega/2.0/vega-iap-overview), [test tools](https://developer.amazon.com/docs/vega/2.0/vega-test-tools-overview) |

Desktop Chrome is a stand-in for `file://` and CORS behaviour only. It is not the Vega engine. The probe reports desktop Chrome 159 with wasm, SIMD, threads (validate), WebGL2 and IndexedDB all OK; `SharedArrayBuffer` is absent because the page is not cross-origin isolated.

## What changed in the storefront

These are opt-in. The default build is unchanged: 91/91 vitest pass, and `npm run build` still emits `/assets/…`.

- `vite build --mode vega` (`frontend-v3/.env.vega`):
  - sets `base: './'`
  - runs [`vite-plugin-singlefile`](https://github.com/richardtallent/vite-plugin-singlefile) (MIT, dev dependency), which inlines the JS and CSS into one `dist-vega/index.html`
  - inlines the `.wasm` as a `data:application/wasm;base64` URL, which `vite-plugin-wasm` instantiates directly
  - `just vega-web` fails if any `./assets/` reference is left
- This replaced the first-cut `scripts/inline-html.mjs` (commit `0bb4410`). Output is the same: 762.6 kB against 763.2 kB, and the same `file://` boot result.
- `VITE_ROUTER=hash` switches to hash-mode history. `VITE_API_BASE` sets an absolute API base. Both env vars are typed in `env.d.ts`.
- `vitest.config.ts` now calls the vite config function, since `vite.config.ts` became mode-aware.

## Vega host app

`vega/` holds the parts that don't need the SDK:

- `assets/probe.html`: capability probe. It reports the UA and Chromium version, wasm instantiate, SIMD and threads via `validate`, `SharedArrayBuffer`/`crossOriginIsolated`, WebGL1/2, IndexedDB, localStorage, https fetch, and `file://` fetch of `probe.wasm`. It posts the results as JSON through `window.ReactNativeWebView.postMessage`. It also has buttons for IAP `getProducts`/`purchase` (`?sku=` override).
- `spike/App.tsx`: **draft** host. It loads the probe, the `file://` storefront, or an https URL in `@amazon-devices/webview`, and logs the probe JSON. It maps `iap.getProducts` and `iap.purchase` to `react-native-iap` and injects `window.__iapResult(...)` back into the page. To be merged into the app that `vega project generate --template vegaWebview` creates.
- `spike/manifest.additions.toml`: the WebView renderer service. IAP manifest entries are to be taken from the IAP lib docs (not guessed).

Just recipes:

- `vega-web`: builds the single-file storefront into `vega/assets/storefront/`.
- `vega-check`: runs the desktop-Chrome `file://` check.
- `vega-build` and `vega-run`: guarded, they need the SDK and the generated app.

## Part 2 — steps once the SDK is approved

1. Install the SDK as on [install-vega-sdk](https://developer.amazon.com/docs/vega/2.0/install-vega-sdk):
   - Rosetta 2
   - `brew install binutils coreutils gawk findutils grep jq lz4 gnu-sed watchman`
   - `curl -fsSL https://sdk-installer.vega.labcollab.net/get_vvm.sh | bash`. The installer edits shell profiles; back them up first.
2. `vega project generate --template vegaWebview --name anycommerce --packageId com.fungiblefarm.anycommerce.vega --outputDir vega/app`. Then `vega project update-manifest --os-min 2.0 --os-version 2.0`, and merge `spike/*`.
3. Run `just vega-run`. Record the probe JSON (Chromium version, wasm, SIMD, threads) in the table above.
4. Switch `SOURCE` to `storefront` and to an https staging URL; note boot, wasm and API behaviour for each.
5. Try IAP `getProducts` and `purchase` on the Virtual Device. Record the exact error (expect `NOT_SUPPORTED` or `FAILED`) and the App Tester / DevTest setup it needs.

## Go / no-go (provisional)

- **Path A looks viable for browsing and cart:** the storefront runs fully self-contained from `file://` once built with `--mode vega`. The open risks are:
  - **R1:** whether the Vega Chromium supports wasm at all. This is undocumented, and if it doesn't, path A is dead.
  - **R2:** API origin. Either the backend allows CORS for origin `null`, or the page loads from an https origin instead of `file://`. The https route also gives a real origin for OIDC and Stripe.
  - **R3:** IAP. The docs say `purchase()` is `NOT_SUPPORTED` today, so payments on Fire TV may need to wait, whichever path we take.
- **Fall back to path B** (RN for Vega UI + Rust core as a C++ Turbo Module) only if R1 fails. IAP is the same bridge problem on either path.
- **Needs a real Fire TV Stick 4K Select:** performance of a 745 KiB single file plus 400 KB of wasm on device hardware, D-pad focus navigation in the Vue UI (WebView spatial navigation), and Live App Testing for IAP.
