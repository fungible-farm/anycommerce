import { ref } from 'vue';
import { ApiError, message } from '@/api/client';

/** Runs one piece of work at a time and keeps its error for the page. An ended session is not a page error:
 *  the router takes over. */
export function useTask() {
  const busy = ref(false);
  const error = ref<string | null>(null);
  async function run(work: () => Promise<void>) {
    busy.value = true;
    error.value = null;
    try {
      await work();
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) error.value = message(e);
    } finally {
      busy.value = false;
    }
  }
  return { busy, error, run };
}
