import { computed, ref, watch, type Ref } from 'vue';
import { useRoute } from 'vue-router';
import { useTask } from '@/lib/task';
import { rangeOf, type Range } from './report';

/** Loads a report for the range in the address bar, and again when it changes. The old one stays up meanwhile. */
export function useReport<T>(load: (r: Range) => Promise<T>) {
  const route = useRoute();
  const { busy, error, run } = useTask();
  const report = ref() as Ref<T | undefined>;
  const name = route.name;
  const range = computed(() => rangeOf(route.query));
  let latest = 0;
  watch(
    () => JSON.stringify(range.value),
    () => {
      if (route.name !== name) return; // on the way to another page
      const mine = ++latest;
      void run(async () => {
        const r = await load(range.value);
        if (mine === latest) report.value = r;
      });
    },
    { immediate: true },
  );
  return { busy, error, report, range };
}
