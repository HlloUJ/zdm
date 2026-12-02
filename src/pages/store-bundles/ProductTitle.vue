<template>
  <t-tooltip
    v-model:visible="open"
    :disabled="!hasTip"
    :placement="twoLines ? 'bottom-left' : 'bottom'"
    overlay-class-name="bh-full-name-tip"
    :content="fitColumn && !truncated ? reason : name"
    :popper-options="below"
  >
    <component
      :is="clickable ? 'button' : 'span'"
      ref="label"
      :type="clickable ? 'button' : undefined"
      :class="[twoLines ? 'bh-card-product-name bo-name' : 'bh-product-name', { 'bh-detail-link': clickable, 'bh-product-name--fit bo-name': fitColumn }]"
      :tabindex="clickable ? undefined : 0"
      :title="twoLines || fitColumn ? '' : undefined"
      :aria-label="name"
      :aria-description="reason || (clickable ? '查看商品详情' : undefined)"
      :onClick="clickable ? activate : undefined"
      @focus="open = hasTip"
      @blur="closeTip"
      @keydown.esc="closeTip"
    >
      {{ display }}
    </component>
  </t-tooltip>
  <span v-if="twoLines" ref="probe" class="bh-card-product-name bh-name-probe" aria-hidden="true"></span>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps<{
  name: string;
  reason?: string;
  clickable: boolean;
  twoLines?: boolean;
  fitColumn?: boolean;
}>();
const emit = defineEmits<{ truncated: [value: boolean]; activate: [] }>();
const label = ref<HTMLElement>();
const probe = ref<HTMLElement>();
const display = ref(props.name);
const open = ref(false);
const truncated = ref(false);
const hasTip = computed(() => props.fitColumn ? truncated.value || !!props.reason : !!props.twoLines || !props.reason);
const below = { modifiers: [{ name: 'flip', enabled: false }] };
const characters = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });
function closeTip() {
  open.value = false;
}
function activate() {
  closeTip();
  emit('activate');
}

function fitCardTitle(element: HTMLElement, measure: HTMLElement) {
  if (!element.clientWidth) return;
  measure.style.width = element.clientWidth + 'px';
  const limit = 2 * parseFloat(getComputedStyle(element).lineHeight);
  function fits(text: string): boolean {
    measure.textContent = text;
    return measure.offsetHeight <= limit + 0.5;
  }
  if (fits(props.name)) {
    display.value = props.name;
    return;
  }
  const parts = Array.from(characters.segment(props.name), (part) => part.segment);
  let low = 0,
    high = parts.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(parts.slice(0, middle).join('') + '...')) low = middle;
    else high = middle - 1;
  }
  display.value = parts.slice(0, low).join('') + '...';
}
function fitTitle() {
  if (!label.value) return;
  if (probe.value) {
    fitCardTitle(label.value, probe.value);
    return;
  }
  const style = getComputedStyle(label.value);
  const limit = props.fitColumn ? label.value.clientWidth : parseFloat(style.maxInlineSize);
  if (props.fitColumn && !limit) return;
  const measure = document.createElement('canvas').getContext('2d');
  if (!measure) return;
  measure.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
  truncated.value = measure.measureText(props.name).width > limit;
  if (!truncated.value) {
    display.value = props.name;
    emit('truncated', false);
    if (!hasTip.value) closeTip();
    return;
  }
  let prefix = '';
  for (const { segment } of characters.segment(props.name)) {
    if (measure.measureText(prefix + segment + '...').width > limit) break;
    prefix += segment;
  }
  display.value = prefix + '...';
  emit('truncated', true);
}
let observer: ResizeObserver | undefined;
onMounted(() => {
  fitTitle();
  document.fonts.ready.then(fitTitle);
  if ((props.twoLines || props.fitColumn) && label.value) {
    let previousWidth = label.value.clientWidth;
    observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === previousWidth) return;
      previousWidth = entry.contentRect.width;
      fitTitle();
    });
    observer.observe(label.value);
  }
});
onBeforeUnmount(() => observer?.disconnect());
watch(() => props.name, fitTitle, { flush: 'post' });
</script>
