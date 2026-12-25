/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Shop handle: fixed for Microsoft sign-in, prefilled for password sign-in. */
  readonly VITE_SHOP_HANDLE?: string;
  /** Staff SSO (Entra ID): `https://login.microsoftonline.com/<tenant>/v2.0`; all three or no button. */
  readonly VITE_STAFF_SSO_ISSUER?: string;
  readonly VITE_STAFF_SSO_CLIENT_ID?: string;
  /** Delegated scope of the backend's API app, `api://…/access`. */
  readonly VITE_STAFF_SSO_SCOPE?: string;
}
