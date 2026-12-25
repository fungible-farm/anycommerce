/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SHOP_DOMAIN?: string;
  /** Header brand and page title (default "Store"). */
  readonly VITE_SHOP_NAME?: string;
  /** Banner shown on every page; empty = none. */
  readonly VITE_SHOP_NOTICE?: string;
  /** Customer SSO (Zitadel): issuer URL; SSO is off unless issuer and client id are set. */
  readonly VITE_OIDC_ISSUER?: string;
  readonly VITE_OIDC_CLIENT_ID?: string;
  /** Zitadel project id (requested as audience; = backend CRK_OIDC_AUDIENCES). */
  readonly VITE_OIDC_PROJECT_ID?: string;
  readonly VITE_STRIPE_PUBLISHABLE_KEY?: string;
  /** "true": the shop has no shipping rates and ships everything free. Otherwise no quote = no shipping. */
  readonly VITE_SHOP_SHIPS_FREE?: string;
}
