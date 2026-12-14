/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SHOP_DOMAIN?: string;
  readonly VITE_STRIPE_PUBLISHABLE_KEY?: string;
  /** "true": the shop has no shipping rates and ships everything free. Otherwise no quote = no shipping. */
  readonly VITE_SHOP_SHIPS_FREE?: string;
}
