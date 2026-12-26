<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { Divider, Text as TypographyText } from 'tdesign-vue-next';
import type { DetailField } from './sheet-data';

const props = defineProps<{ sales: DetailField[]; basic: DetailField[] }>();
const container = ref<HTMLElement>();
const width = ref(0);
const em = ref(14);
const measure = document.createElement('canvas').getContext('2d')!;
let observer: ResizeObserver;
let resizeFrame = 0;
onMounted(() => {
  const node = container.value!;
  const layout = () => {
    const style = getComputedStyle(node);
    measure.font = style.font;
    em.value = parseFloat(style.fontSize);
    width.value = node.clientWidth;
  };
  layout();
  observer = new ResizeObserver(() => {
    // Changing the column count can also resize the observed element.
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(layout);
  });
  observer.observe(node);
});
onUnmounted(() => {
  observer.disconnect();
  cancelAnimationFrame(resizeFrame);
});

const columns = computed(() => width.value >= em.value * 44 ? 2 : 1);
const vertical = computed(() => width.value < em.value * 26);
const labelEm = 9;
const groups = computed(() => [
  { id: 'basic', title: '基础信息', fields: props.basic },
  { id: 'sales', title: '销售信息', fields: props.sales },
].filter(group => group.fields.length));

// Measure the displayed text against the available half row. Never reorder a
// short field past a long one just to occupy the free column.
function span(field: DetailField) {
  if (columns.value === 1) return 1;
  const value = String(field.value ?? '');
  const room = width.value / 2 - (labelEm + 2) * em.value;
  return value.includes('\n') || measure.measureText(value).width > room ||
    measure.measureText(field.label).width > (labelEm - 1) * em.value ? 2 : 1;
}
</script>

<template>
  <div ref="container" class="category-fields">
    <section v-for="group in groups" :key="group.id" :data-group="group.id">
      <Divider />
      <t-descriptions size="small" :column="columns" :colon="false" table-layout="fixed"
        :item-layout="vertical ? 'vertical' : 'horizontal'"
        :label-style="vertical ? undefined : { width: labelEm + 'em', verticalAlign: 'top' }"
        :content-style="{ verticalAlign: 'top' }">
        <template #title>
          {{ group.title }}<span class="count"><TypographyText theme="secondary">{{ group.fields.length }} 项</TypographyText></span>
        </template>
        <t-descriptions-item v-for="(field, index) in group.fields" :key="index" :span="span(field)">
          <template #label>
            <span class="field-label"><TypographyText theme="secondary">{{ field.label }}</TypographyText></span>
          </template>
          <TypographyText v-if="field.value == null || field.value === ''" theme="secondary">未填写</TypographyText>
          <span v-else class="field-value">{{ field.value }}</span>
        </t-descriptions-item>
      </t-descriptions>
    </section>
  </div>
</template>

<style scoped>
.category-fields {
  min-width: 0;
  grid-area: fields;
  font: var(--td-font-body-medium);
  overflow-wrap: anywhere;
}
.count { margin-inline-start: var(--td-comp-margin-s); }
.field-label { display: block; text-wrap: balance; }
.field-value { display: block; white-space: pre-line; padding-inline-end: 1em; }
[data-group="sales"] .field-value { font: var(--td-font-mark-medium); }
</style>
