<template>
  <div class="product-list-identity">
    <div class="identity-name-line">
      <t-tag v-if="specChanged" theme="warning" variant="light" class="spec-change-label">规格变更</t-tag>
      <div ref="nameElement" class="product-name">
        <t-tooltip
          :visible="nameTipVisible"
          :content="name"
          placement="bottom-left"
          overlay-class-name="product-name-tooltip"
          :popper-options="belowName"
        >
          <span
            :aria-label="name"
            :tabindex="displayName !== name ? 0 : undefined"
            @mouseenter="nameTipVisible = true"
            @mouseleave="nameTipVisible = false"
            @focus="nameTipVisible = true"
            @blur="nameTipVisible = false"
            @keydown.esc="nameTipVisible = false"
          >{{ displayName }}</span>
        </t-tooltip>
      </div>
    </div>
    <div class="product-code" :class="{ 'slab-code': slabCode !== undefined }">
      ID：{{ productId }}<ProductIdCopy kind="商品" :value="productId" />
      <ProductListStatusTag v-if="status" class="product-status" :status="status" />
    </div>
    <ProductUpstreamTags v-if="upstreamStates?.length" :states="upstreamStates" />
    <div v-if="slabCode !== undefined" class="slab-code">大板编号：{{ slabCode }}</div>
  </div>
</template>

<script lang="ts">
export const productIdentityColumnWidth = 344;
const belowName = { modifiers: [{ name: 'flip', enabled: false }] };
let measure: CanvasRenderingContext2D | null;
</script>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import ProductListStatusTag from '@/components/ProductListStatusTag.vue';
import ProductIdCopy from '@/components/ProductIdCopy.vue';
import ProductUpstreamTags from '@/pages/finished-stock/shared/ProductUpstreamTags.vue';
import type { ProductUpstreamState } from '@/services/productUpstreamStates';
import { fitSingleLineText } from '@/utils/fitSingleLineText';

const props = defineProps<{
  name: string;
  productId: number | string;
  status?: string;
  upstreamStates?: ProductUpstreamState[];
  slabCode?: string;
  specChanged?: boolean;
}>();
const nameElement = ref<HTMLElement>();
const displayName = ref(props.name);
const nameTipVisible = ref(false);
let observer: ResizeObserver | undefined;

function hideNameTip() {
  nameTipVisible.value = false;
}
function dismissTipOutsideName(event: PointerEvent) {
  if (!(event.target instanceof Node) || !nameElement.value?.contains(event.target)) hideNameTip();
}

watch(nameTipVisible, (visible, _previous, onCleanup) => {
  if (!visible) return;
  window.addEventListener('scroll', hideNameTip, { capture: true, passive: true });
  window.addEventListener('resize', hideNameTip);
  window.addEventListener('blur', hideNameTip);
  window.addEventListener('pointermove', dismissTipOutsideName, { capture: true, passive: true });
  onCleanup(() => {
    window.removeEventListener('scroll', hideNameTip, true);
    window.removeEventListener('resize', hideNameTip);
    window.removeEventListener('blur', hideNameTip);
    window.removeEventListener('pointermove', dismissTipOutsideName, true);
  });
}, { flush: 'sync' });

function fitName() {
  const label = nameElement.value;
  if (!label || !label.clientWidth || !measure) {
    displayName.value = props.name;
    return;
  }
  const style = getComputedStyle(label);
  measure.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
  displayName.value = fitSingleLineText(props.name, label.clientWidth, measure).text;
}

onMounted(() => {
  measure ??= document.createElement('canvas').getContext('2d');
  fitName();
  void document.fonts?.ready.then(fitName);
  if (nameElement.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => {
      hideNameTip();
      fitName();
    });
    observer.observe(nameElement.value);
  }
});
onBeforeUnmount(() => observer?.disconnect());
watch(() => [props.name, props.productId], () => {
  hideNameTip();
  fitName();
}, { flush: 'post' });
</script>

<style scoped>
.product-list-identity {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--td-size-2);
}
.identity-name-line {
  display: flex;
  align-items: center;
  gap: var(--td-size-2);
}
.identity-name-line .spec-change-label {
  flex: none;
  font: var(--td-font-body-small);
}
.product-name {
  flex: 1;
  min-width: 0;
  display: block;
  overflow: hidden;
  white-space: nowrap;
  font: var(--td-font-body-small);
  color: var(--td-text-color-primary);
}
:global(.product-name-tooltip),
:global(.product-name-tooltip .t-popup__content) {
  pointer-events: none;
}
:global(.product-name-tooltip.t-popup--animation-leave-active),
:global(.product-name-tooltip[data-popper-reference-hidden]) {
  display: none;
}
.product-code {
  display: flex;
  align-items: center;
}
.product-status {
  margin-inline-start: var(--td-comp-margin-s);
}
.product-code,
.slab-code {
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.slab-code {
  color: var(--td-text-color-placeholder);
}
.product-list-identity :deep(.t-tag.t-size-s) {
  font-size: calc(var(--td-font-size-body-small) - 1px);
}
</style>
