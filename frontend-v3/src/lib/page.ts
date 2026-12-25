import { ref } from 'vue';

const shopName = () => import.meta.env.VITE_SHOP_NAME || 'Store';

/** Browser tab: "Pure (print) · Shop", or the shop's name alone. */
export function setTitle(page?: string) {
  document.title = page ? `${page} · ${shopName()}` : shopName();
}

/** True when a part of the site could not be downloaded, even after one reload. */
export const loadFailed = ref(false);

const RELOADED_AT = 'chunk-reloaded-at';
/**
 * A page's code is fetched when first visited. After a deploy, or on a bad connection, that can fail and
 * would leave an empty page: reload once to pick up the current version, and if that does not help, say so.
 */
export function recoverFromMissingChunk(
  reload: () => void,
  storage: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage,
) {
  if (Date.now() - Number(storage.getItem(RELOADED_AT) ?? 0) < 30_000) {
    loadFailed.value = true;
    return;
  }
  storage.setItem(RELOADED_AT, String(Date.now()));
  reload();
}
