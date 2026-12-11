<template>
  <div class="cashier-footer-note" aria-label="订单备注">
    <div ref="textColumn" class="cashier-footer-note__content">
      <t-tooltip
        v-model:visible="tipVisible"
        :disabled="!truncated"
        placement="top-left"
        overlay-class-name="cashier-footer-note-tooltip"
      >
        <template #content><span class="cashier-footer-note-tooltip__text">{{ note }}</span></template>
        <span
          class="cashier-footer-note__text cashier-footer-note__summary"
          :tabindex="truncated ? 0 : undefined"
          :aria-label="truncated ? note : undefined"
          @focus="tipVisible = truncated"
          @blur="tipVisible = false"
        >{{ displayText }}</span>
      </t-tooltip>
      <span ref="measure" class="cashier-footer-note__text cashier-footer-note__measure" aria-hidden="true" />
    </div>
    <t-button
      theme="default"
      variant="text"
      size="small"
      shape="square"
      aria-label="删除订单备注"
      title="删除订单备注"
      @click="$emit('remove')"
    >
      <template #icon><DeleteIcon aria-hidden="true" /></template>
    </t-button>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { DeleteIcon } from 'tdesign-icons-vue-next';

const props = defineProps<{ note: string }>();
defineEmits<{ remove: [] }>();

const textColumn = ref<HTMLElement>();
const measure = ref<HTMLElement>();
const displayText = ref(props.note.trim());
const truncated = ref(false);
const tipVisible = ref(false);
const characters = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });
let observer: ResizeObserver | undefined;

function fitNote() {
  const probe = measure.value;
  if (!probe?.offsetWidth) return;
  const text = props.note.trim();
  const maxHeight = parseFloat(getComputedStyle(probe).lineHeight) * 2;
  probe.textContent = text;
  truncated.value = probe.offsetHeight > maxHeight;
  if (!truncated.value) {
    displayText.value = text;
    tipVisible.value = false;
    probe.textContent = '';
    return;
  }

  const segments = Array.from(characters.segment(text), ({ segment }) => segment);
  let included = 0;
  let limit = segments.length - 1;
  while (included < limit) {
    const length = Math.ceil((included + limit) / 2);
    probe.textContent = segments.slice(0, length).join('').trimEnd() + '...';
    if (probe.offsetHeight <= maxHeight) included = length;
    else limit = length - 1;
  }
  displayText.value = segments.slice(0, included).join('').trimEnd() + '...';
  probe.textContent = '';
}

onMounted(() => {
  fitNote();
  void document.fonts.ready.then(fitNote);
  observer = new ResizeObserver(fitNote);
  if (textColumn.value) observer.observe(textColumn.value);
});
onBeforeUnmount(() => observer?.disconnect());
watch(() => props.note, fitNote, { flush: 'post' });
</script>
