# Storefront SSO (Zitadel)

The storefront signs shoppers in at Zitadel (authorization code + PKCE, `oidc-client-ts`) and sends the
Zitadel **JWT access token** straight to the API as `Authorization: Bearer …`. The backend verifies it against
the shop's issuer, links it to a customer and accepts it on every customer route (backend
`docs/zitadel-sso.md`, SSO stack PRs 15–17). One Zitadel session = one login across `app4.dog`,
`shop.app4.dog` and the in-game shop; sign-out calls Zitadel `end_session` (global logout).

## Build-time config

| Var | Example | Notes |
|---|---|---|
| `VITE_OIDC_ISSUER` | `https://auth.app4.dog` | Must equal the backend's `CRK_OIDC_ISSUER` (or the shop's issuer row). |
| `VITE_OIDC_CLIENT_ID` | `3189…@app4dog` | Zitadel *User Agent* app, PKCE, **access token type JWT**. |
| `VITE_OIDC_PROJECT_ID` | `3189…` | Optional; adds `urn:zitadel:iam:org:project:id:<id>:aud` so the token's `aud` contains the project (the backend's `CRK_OIDC_AUDIENCES`). |

Issuer **and** client id unset → sign-in UI hidden, guest checkout unchanged.
Docker / `compose.demo.yaml`: pass `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_PROJECT_ID` (build args).

Zitadel app redirect URIs: `https://<shop>/auth/callback`; post-logout: `https://<shop>/`.

## Flow

1. Header *Sign in* → `signinRedirect({ state: { returnTo } })`.
2. `/auth/callback` → `signinRedirectCallback()`; token stored in `localStorage` (`WebStorageStateStore`; survives tabs/reloads — ⚠️ readable by any XSS, so keep the CSP strict);
   redirect to `returnTo` only if it is a same-site path (`/x`, not `//host`).
3. `api` client adds the bearer; silent renew swaps it in place; expiry clears it.
4. `/account` → `GET /storefront/api/v1/customers/me`. **422** = IdP email not verified (backend links accounts
   by verified email only) → shopper is asked to verify.

Code: `frontend-v3/src/auth/index.ts` (config, scopes, token holder), `src/stores/auth.ts` (pinia),
`src/views/AuthCallbackView.vue`, `src/views/AccountView.vue`. Tests: `src/auth/__tests__`,
`src/views/__tests__/AuthViews.test.ts` (`just test-frontend`).
