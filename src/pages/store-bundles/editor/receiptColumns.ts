import { onBeforeUnmount, onMounted, shallowRef, watch, type Ref } from 'vue';

// The approved reference places the column starts at 0%, 29%, 60%, and 83%.
const defaultShares = [25, 27, 19, 17];
const defaultGapShare = 0.04;
const gapCount = defaultShares.length - 1;

const sum = (widths: number[]) => widths.reduce((total, width) => total + width, 0);
const fits = (required: number[], columns: number[]) => required.every((width, index) => width <= columns[index]);

function measureCell(cell: HTMLTableCellElement, range: Range) {
  const content = cell.querySelector('.ds-receipt-name-measure') ?? cell;
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  let width = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    range.selectNodeContents(node);
    width += range.getBoundingClientRect().width;
  }
  const style = getComputedStyle(cell);
  return Math.ceil(width + parseFloat(style.paddingInlineStart) + parseFloat(style.paddingInlineEnd));
}

export function useReceiptColumns(surface: Ref<HTMLElement | null>, detail: () => unknown[]) {
  const style = shallowRef<Record<string, string>>();
  let lastWidth = 0;
  let lastColumns: number[] | undefined;
  let lastNameDemand = 0;
  let observer: ResizeObserver | undefined;

  function update() {
    const container = surface.value;
    const table = container?.querySelector('table');
    if (!container || !table) return;
    const width = container.getBoundingClientRect().width;
    if (!width) return;
    if (width !== lastWidth) lastColumns = undefined;
    lastWidth = width;

    const range = document.createRange();
    const required = [0, 0, 0, 0];
    let nameMinimum = 0;
    for (const row of table.rows) {
      if (row.cells.length !== required.length) continue;
      Array.from(row.cells).forEach((cell, index) => {
        const needed = measureCell(cell, range);
        required[index] = Math.max(required[index], needed);
        if (index === 0 && row.parentElement?.tagName !== 'TBODY') nameMinimum = Math.max(nameMinimum, needed);
      });
    }

    const minimumGap = parseFloat(getComputedStyle(container).columnGap);
    const defaultGap = Math.max(minimumGap, width * defaultGapShare);
    const baseline = defaultShares.map(share => (width - defaultGap * gapCount) * share / sum(defaultShares));
    let columns = baseline;
    let tableWidth = width;
    if (!fits(required, baseline)) {
      // An existing truncation alone should not move columns again when the content gets shorter.
      if (lastColumns && required[0] <= Math.max(lastColumns[0], lastNameDemand)
          && fits(required.slice(1), lastColumns.slice(1))) return;

      const numeric = required.slice(1);
      tableWidth = Math.max(width, nameMinimum + sum(numeric) + minimumGap * gapCount);
      const available = tableWidth - minimumGap * gapCount;
      const nameWidth = Math.min(Math.max(required[0], baseline[0]), available - sum(numeric));
      const numericHeadroom = numeric.map((needed, index) => Math.max(0, baseline[index + 1] - needed));
      const headroomShare = Math.min(1, Math.max(0, available - nameWidth - sum(numeric)) / (sum(numericHeadroom) || 1));
      columns = [nameWidth, ...numeric.map((needed, index) => needed + numericHeadroom[index] * headroomShare)];
    }
    lastColumns = columns;
    lastNameDemand = required[0];
    style.value = {
      '--ds-receipt-columns': columns.map(column => column + 'px').join(' '),
      '--ds-receipt-gap': (tableWidth - sum(columns)) / gapCount + 'px',
      '--ds-receipt-width': tableWidth + 'px',
    };
  }

  watch(detail, update, { flush: 'post' });
  onMounted(() => {
    update();
    observer = new ResizeObserver(update);
    if (surface.value) observer.observe(surface.value);
    void document.fonts.ready.then(update);
  });
  onBeforeUnmount(() => observer?.disconnect());
  return style;
}
