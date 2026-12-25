/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SHOP_DOMAIN?: string;
  /** Customer SSO (Zitadel): issuer URL; SSO is off unless issuer and client id are set. */
  readonly VITE_OIDC_ISSUER?: string;
  readonly VITE_OIDC_CLIENT_ID?: string;
  /** Zitadel project id (requested as audience; = backend CRK_OIDC_AUDIENCES). */
  readonly VITE_OIDC_PROJECT_ID?: string;
  readonly VITE_STRIPE_PUBLISHABLE_KEY?: string;
  /** "true": the shop has no shipping rates and ships everything free. Otherwise no quote = no shipping. */
  readonly VITE_SHOP_SHIPS_FREE?: string;
  /** "hash": hash-mode router (file:// hosts such as the Fire TV Vega WebView). Default: history mode. */
  readonly VITE_ROUTER?: string;
  /** Absolute storefront API base (e.g. https://shop.example/storefront/api/v1). Default: same-origin /storefront/api/v1. */
  readonly VITE_API_BASE?: string;
}
