<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps<{ text: string }>();
const host = ref<HTMLElement>();
const probe = ref<HTMLElement>();
const display = ref('');
const visible = ref(false);
const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });

function fit() {
  const width = host.value?.clientWidth;
  const measure = probe.value;
  if (!width || !measure) return;
  const full = props.text;
  const fits = (text: string) => {
    measure.textContent = text;
    return measure.getBoundingClientRect().width <= width;
  };
  if (fits(full)) {
    display.value = full;
  } else {
    const parts = Array.from(segmenter.segment(full), part => part.segment);
    const shorten = (length: number) => parts.slice(0, length).join('').trimEnd() + '...';
    let left = 0, right = parts.length - 1;
    while (left < right) {
      const mid = Math.ceil((left + right) / 2);
      if (fits(shorten(mid))) left = mid;
      else right = mid - 1;
    }
    display.value = shorten(left);
  }
  measure.textContent = '';
}

const observer = new ResizeObserver(fit);
onMounted(() => {
  observer.observe(host.value!);
  fit();
  void document.fonts.ready.then(fit);
});
watch(() => props.text, fit, { flush: 'post' });
onBeforeUnmount(() => observer.disconnect());
</script>

<template>
  <span ref="host" class="one-line">
    <t-tooltip v-model:visible="visible" placement="bottom-left">
      <template #content><span class="checkout-tip">{{text}}</span></template>
      <span class="one-line__value" tabindex="0" :aria-label="text"
        @focus="visible=true" @blur="visible=false" @keydown.esc.stop="visible=false">{{display}}</span>
    </t-tooltip>
    <span ref="probe" class="one-line__probe" aria-hidden="true" />
  </span>
</template>

<style scoped>
.checkout-tip { white-space: pre-wrap; overflow-wrap: anywhere; }
.one-line { position:relative; display:block; min-width:0; width:100%; white-space:nowrap; overflow:hidden }
.one-line__probe { position:absolute; left:0; top:0; visibility:hidden; width:max-content }
.one-line__value:focus-visible { outline:1px solid var(--td-brand-color); outline-offset:-1px }
</style>
