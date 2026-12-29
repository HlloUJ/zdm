<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { Divider, Text as TypographyText } from 'tdesign-vue-next';
import { contentWidthKey } from './ProductDetailDrawer.vue';

type Field = { label: string; value?: string | number | null };
const props = defineProps<{ sales: Field[]; basic: Field[]; emphasizeSales?: boolean }>();
const groups = computed(() => [
  { id: 'basic', title: '基础信息', fields: props.basic },
  { id: 'sales', title: '销售信息', fields: props.sales },
].filter(group => group.fields.length));
const preferred = inject(contentWidthKey)!;
const container = ref<HTMLElement>();
const tracks = ref('');
let observer: ResizeObserver;
let frame = 0;
const textMetrics = document.createElement('canvas').getContext('2d')!;

// Include the title and category next to the photo, but never size the drawer to rich-text images.
function headingWidth(node: HTMLElement) {
  const heading = node.parentElement?.querySelector<HTMLElement>('.product-heading');
  if (!heading) return 0;
  let text = 0;
  for (const line of heading.querySelectorAll('.product-name, .product-category')) {
    textMetrics.font = getComputedStyle(line).font;
    text = Math.max(text, textMetrics.measureText(line.textContent ?? '').width);
  }
  return Math.ceil(node.clientWidth - heading.clientWidth + text);
}

// Read the natural widths of the actual typography, independent of the current grid tracks.
// Both sections share the same columns. A trailing unpaired value can use the whole row.
function measure() {
  const node = container.value!;
  const labels = [0, 0], values = [0, 0];
  let trailing = 0;
  for (const section of node.querySelectorAll('section')) {
    const cells = section.querySelectorAll<HTMLElement>('.field-label, .field-value');
    for (let i = 0; i < cells.length; i += 2) {
      const col = (i / 2) % 2;
      labels[col] = Math.max(labels[col], Math.ceil(cells[i].getBoundingClientRect().width));
      const width = Math.ceil(cells[i + 1].getBoundingClientRect().width);
      if (col === 0 && i + 2 === cells.length) trailing = Math.max(trailing, width);
      else values[col] = Math.max(values[col], width);
    }
  }
  // The vertical scrollbar uses part of the drawer's inner width. Keep both pairs
  // on the same row even at the drawer limit, where only the table scrolls.
  const body = node.closest<HTMLElement>('.t-drawer__body');
  const gutter = body ? body.offsetWidth - body.clientWidth : 0;
  const paired = labels[0] + values[0] + labels[1] + values[1];
  preferred.value = Math.max(headingWidth(node), paired, labels[0] + trailing) + gutter;
  const pair = (label: number, value: number) => `${label}px minmax(${value}px, 1fr)`;
  tracks.value = pair(labels[0], values[0]) + ' ' + pair(labels[1], values[1]);
}

function observe() {
  observer.disconnect();
  observer.observe(container.value!);
  container.value!.querySelectorAll('.field-label, .field-value').forEach(cell => observer.observe(cell));
  measure();
}
onMounted(() => {
  observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(measure);
  });
  observe();
});
watch(groups, observe, { flush: 'post' });
onUnmounted(() => { observer.disconnect(); cancelAnimationFrame(frame); });
</script>

<template>
  <div ref="container" class="category-fields" :class="{ emphasizeSales }" :style="{ '--detail-tracks': tracks }">
    <section v-for="group in groups" :key="group.id" :data-group="group.id">
      <Divider />
      <t-descriptions size="small" :column="2" :colon="false" table-layout="fixed">
        <template #title>
          {{ group.title }}<span class="count"><TypographyText theme="secondary">{{ group.fields.length }} 项</TypographyText></span>
        </template>
        <t-descriptions-item v-for="(field, index) in group.fields" :key="index">
          <template #label>
            <span class="field-label"><TypographyText theme="secondary">{{ field.label }}</TypographyText></span>
          </template>
          <span class="field-value">
            <TypographyText v-if="field.value == null || field.value === ''" theme="secondary">未填写</TypographyText>
            <template v-else>{{ field.value }}</template>
          </span>
        </t-descriptions-item>
      </t-descriptions>
    </section>
  </div>
</template>

<style scoped>
.category-fields { min-width: 0; grid-area: fields; font: var(--td-font-body-medium); }
.category-fields :deep(table) { display: block; overflow-x: auto; }
.category-fields :deep(tbody) { display: block; }
.category-fields :deep(tr) { display: grid; grid-template-columns: var(--detail-tracks); }
.category-fields :deep(td[colspan="3"]) { grid-column: span 3; }
.count { margin-inline-start: var(--td-comp-margin-s); }
.field-label, .field-value {
  display: block;
  white-space: nowrap;
  width: max-content;
  box-sizing: border-box;
  min-width: 8em;
  padding-inline-end: 1.5em;
}
.field-value { min-width: 14em; font: var(--td-font-body-medium); }
.emphasizeSales [data-group="sales"] .field-value { font: var(--td-font-mark-medium); }
</style>
