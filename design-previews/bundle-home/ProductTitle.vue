<template>
  <t-tooltip v-model:visible="open" placement="bottom" :content="name" :popper-options="below">
    <span ref="label" class="bh-product-name" tabindex="0" :aria-label="name"
      @focus="open = true" @blur="open = false" @keydown.esc="open = false">{{ display }}</span>
  </t-tooltip>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';

const props = defineProps<{ name: string }>();
const label = ref<HTMLElement>();
const display = ref(props.name);
const open = ref(false);
const below = { modifiers: [{ name: 'flip', enabled: false }] };
const characters = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });

function fitTitle() {
  if (!label.value) return;
  const style = getComputedStyle(label.value);
  const measure = document.createElement('canvas').getContext('2d');
  if (!measure) return;
  measure.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
  const limit = parseFloat(style.maxInlineSize);
  if (measure.measureText(props.name).width <= limit) {
    display.value = props.name;
    return;
  }
  let prefix = '';
  for (const { segment } of characters.segment(props.name)) {
    if (measure.measureText(prefix + segment + '...').width > limit) break;
    prefix += segment;
  }
  display.value = prefix + '...';
}
onMounted(() => {
  fitTitle();
  document.fonts.ready.then(fitTitle);
});
watch(() => props.name, fitTitle, { flush: 'post' });
</script>
