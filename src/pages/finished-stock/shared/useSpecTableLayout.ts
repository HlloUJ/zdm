import { computed, nextTick, onUpdated, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue';
import type { PrimaryTableCol } from 'tdesign-vue-next';

/** Keep the measured column widths when a row switches from display to editing. */
export function useSpecTableLayout<T extends PrimaryTableCol>(
  baseColumns: ComputedRef<T[]>,
  editorWidths: ComputedRef<ReadonlyMap<string, number>>,
  retainWidths: ComputedRef<boolean>,
  imageField: Readonly<Ref<string | null>>,
) {
  const tableElement = ref<HTMLElement>();
  const widths = ref<number[]>([]);
  const viewportWidth = ref(0);
  let signature = '';
  let version = 0;
  let disposed = false;
  const measured = computed(() => widths.value.length > 0 && widths.value.length === baseColumns.value.length);
  const fixedLayout = computed(() => measured.value && editorWidths.value.size > 0);
  const fittedWidths = computed(() => {
    if (!measured.value) return [];
    const fitted = baseColumns.value.map((column, index) =>
      Math.max(widths.value[index], editorWidths.value.get(String(column.colKey)) ?? 0),
    );
    const unusedWidth = viewportWidth.value - fitted.reduce((sum, width) => sum + width, 0);
    // Keep the oversell switch and pinned actions at their measured content widths.
    const flexible = baseColumns.value.map((column) => !column.fixed && column.colKey !== 'allowOversell');
    const flexibleCount = flexible.filter(Boolean).length;
    if (unusedWidth <= 0 || !flexibleCount) return fitted;
    const extra = unusedWidth / flexibleCount;
    return fitted.map((width, index) => flexible[index] ? width + extra : width);
  });
  const contentWidth = computed(() => fittedWidths.value.length
    ? `max(100%, ${fittedWidths.value.reduce((sum, width) => sum + width, 0)}px)`
    : 'max-content');
  const columns = computed(() => baseColumns.value.map((column, index) => fittedWidths.value[index]
    ? { ...column, width: fittedWidths.value[index] }
    : column));
  const layoutSignature = () => {
    const element = tableElement.value;
    return JSON.stringify([
      Array.from(element?.querySelectorAll('thead th') ?? [], (header) => header.textContent),
      element?.querySelectorAll('tbody tr').length,
      Array.from(element?.querySelectorAll('.spec-name-cell') ?? [], (cell) => cell.textContent).sort(),
    ]);
  };
  const captureWidths = () => {
    const headers = tableElement.value?.querySelectorAll('.t-table__content > table > thead th');
    if (!headers?.length) return;
    const measuredWidths = Array.from(headers, (header) => Math.ceil(header.getBoundingClientRect().width));
    if (measuredWidths.every((width) => width > 0)) {
      version += 1;
      widths.value = measuredWidths;
    }
  };
  const measure = async () => {
    if (fixedLayout.value) return;
    const current = ++version;
    signature = layoutSignature();
    widths.value = [];
    await nextTick();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    if (disposed || current !== version) return;
    captureWidths();
  };
  watch(imageField, () => {
    widths.value = [];
    if (tableElement.value) void measure();
  });
  watch(
    tableElement,
    (element, _previous, onCleanup) => {
      if (!element) return;
      const viewport = element.querySelector<HTMLElement>('.t-table__content') ?? element;
      const observer = new ResizeObserver(() => {
        if (viewport.clientWidth === viewportWidth.value) return;
        viewportWidth.value = viewport.clientWidth;
        void measure();
      });
      observer.observe(viewport);
      viewportWidth.value = viewport.clientWidth;
      void measure();
      onCleanup(() => {
        observer.disconnect();
        version += 1;
      });
    },
    { flush: 'post' },
  );
  onUpdated(() => {
    if (!tableElement.value) return;
    const nextSignature = layoutSignature();
    if (signature === nextSignature) return;
    if (retainWidths.value && measured.value) signature = nextSignature;
    else void measure();
  });
  onBeforeUnmount(() => {
    disposed = true;
    version += 1;
  });
  return { tableElement, contentWidth, columns, fixedLayout };
}
