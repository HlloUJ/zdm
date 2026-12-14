import { ref, watch } from 'vue';
import { getAuthToken } from '@/services/http';

const privateImage = /^\/api\/store\/sales-orders\/(?:[0-9]+|cashier\/services\/[0-9]+)\/images\/[0-9]+$/;

export function useSalesOrderImage(source: () => string | null | undefined) {
  const url = ref('');
  watch(source, async (value, _, onCleanup) => {
    url.value = '';
    if (!value) return;
    if (!privateImage.test(value)) {
      url.value = value;
      return;
    }

    const controller = new AbortController();
    let objectUrl = '';
    onCleanup(() => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    });
    try {
      const base = import.meta.env.VITE_API_BASE_URL ?? '/api';
      const response = await fetch(base + value.slice('/api'.length), {
        headers: { Authorization: 'Bearer ' + getAuthToken() },
        signal: controller.signal,
        redirect: 'error',
      });
      if (!response.ok) return;
      const image = await response.blob();
      if (!controller.signal.aborted) url.value = objectUrl = URL.createObjectURL(image);
    } catch {
      // An unavailable or cancelled image uses the interface's existing fallback.
    }
  }, { immediate: true });
  return url;
}
