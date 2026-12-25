/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SHOP_DOMAIN?: string;
  /** Header brand and page title (default "Store"). */
  readonly VITE_SHOP_NAME?: string;
  /** Banner shown on every page; empty = none. */
  readonly VITE_SHOP_NOTICE?: string;
  /** Headline sentence on the home page, beside the newest product; empty = no headline section. */
  readonly VITE_SHOP_TAGLINE?: string;
  /** Shop handle, prefilled at staff login (/admin). */
  readonly VITE_SHOP_HANDLE?: string;
  /** Country preselected at checkout, ISO 3166-1 alpha-2 (default US). */
  readonly VITE_SHOP_COUNTRY?: string;
  /** Staff SSO (Entra ID) on /admin: `https://login.microsoftonline.com/<tenant>/v2.0`; all three or no button. */
  readonly VITE_STAFF_SSO_ISSUER?: string;
  readonly VITE_STAFF_SSO_CLIENT_ID?: string;
  /** Delegated scope of the backend's API app, `api://…/access`. */
  readonly VITE_STAFF_SSO_SCOPE?: string;
  /** Customer SSO (Zitadel): issuer URL; SSO is off unless issuer and client id are set. */
  readonly VITE_OIDC_ISSUER?: string;
  readonly VITE_OIDC_CLIENT_ID?: string;
  /** Zitadel project id (requested as audience; = backend CRK_OIDC_AUDIENCES). */
  readonly VITE_OIDC_PROJECT_ID?: string;
  readonly VITE_STRIPE_PUBLISHABLE_KEY?: string;
  /** PayPal REST app client id (public); empty = no PayPal button. */
  readonly VITE_PAYPAL_CLIENT_ID?: string;
  /** "live", else the sandbox. Must match the backend's PAYPAL_ENV. */
  readonly VITE_PAYPAL_ENV?: string;
  /** "true": the shop has no shipping rates and ships everything free. Otherwise no quote = no shipping. */
  readonly VITE_SHOP_SHIPS_FREE?: string;
}
/** The shop's theme (vite.config.ts). */
declare module '@shop-theme';
