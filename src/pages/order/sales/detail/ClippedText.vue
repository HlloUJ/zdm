<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps<{ text: string }>();
const target = ref<HTMLElement>();
const shown = ref(props.text);
const below = { modifiers: [{ name: 'flip', enabled: false }] };
const probe = document.createElement('span');
probe.style.cssText = 'position:absolute; visibility:hidden; white-space:pre; width:max-content;';
const segments =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-CN', { granularity: 'grapheme' }) : null;

function fit() {
  const el = target.value;
  if (!el) return;
  const width = el.getBoundingClientRect().width;
  // Measure with the rendered font and weight, including CJK fallback glyphs.
  el.append(probe);
  try {
    shown.value = shorten(width);
  } finally {
    probe.remove();
  }
}

function shorten(width: number) {
  const fits = (value: string) => {
    probe.textContent = value;
    return probe.getBoundingClientRect().width <= width;
  };
  if (fits(props.text)) return props.text;

  const chars = segments ? Array.from(segments.segment(props.text), (s) => s.segment) : Array.from(props.text);
  const prefix = (n: number) => chars.slice(0, n).join('').trimEnd() + '...';
  let left = 0,
    right = chars.length;
  while (left + 1 < right) {
    const mid = Math.floor((left + right) / 2);
    if (fits(prefix(mid))) left = mid;
    else right = mid;
  }
  return prefix(left);
}

const observer = new ResizeObserver(fit);
onMounted(() => {
  observer.observe(target.value!);
  document.fonts?.ready.then(fit);
});
watch(() => props.text, fit, { flush: 'post' });
onBeforeUnmount(() => observer.disconnect());
</script>

<template>
  <t-tooltip
    :content="text"
    placement="bottom"
    :popper-options="below"
    :disabled="shown === text"
    :overlay-style="{ pointerEvents: 'none' }"
    :delay="120"
    :destroy-on-close="true"
  >
    <span ref="target" class="clipped" :aria-label="text">{{ shown }}</span>
  </t-tooltip>
</template>

<style scoped>
.clipped {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}
</style>
