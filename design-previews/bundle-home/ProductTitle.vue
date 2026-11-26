<template>
  <t-tooltip v-model:visible="open" :disabled="!!reason" placement="bottom" overlay-class-name="bh-full-name-tip"
    :content="name" :popper-options="below">
    <component :is="clickable ? 'button' : 'span'" ref="label" :type="clickable ? 'button' : undefined"
      class="bh-product-name" :class="{ 'bh-detail-link': clickable }" :tabindex="clickable ? undefined : 0"
      :aria-label="name" :aria-description="reason || (clickable ? '查看商品详情' : undefined)"
      :onClick="clickable ? closeTip : undefined" @focus="open = !reason" @blur="closeTip" @keydown.esc="closeTip">{{ display }}</component>
  </t-tooltip>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';

const props = defineProps<{ name: string; reason?: string; clickable: boolean }>();
const emit = defineEmits<{ truncated: [value: boolean] }>();
const label = ref<HTMLElement>();
const display = ref(props.name);
const open = ref(false);
const below = { modifiers: [{ name: 'flip', enabled: false }] };
const characters = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });
function closeTip() { open.value = false; }

function fitTitle() {
  if (!label.value) return;
  const style = getComputedStyle(label.value);
  const measure = document.createElement('canvas').getContext('2d');
  if (!measure) return;
  measure.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
  const limit = parseFloat(style.maxInlineSize);
  if (measure.measureText(props.name).width <= limit) {
    display.value = props.name;
    emit('truncated', false);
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
onMounted(() => {
  fitTitle();
  document.fonts.ready.then(fitTitle);
});
watch(() => props.name, fitTitle, { flush: 'post' });
</script>
