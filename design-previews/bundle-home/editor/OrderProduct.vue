<template>
  <div class="bo-product" :class="{ 'bo-product--photo': large && photo, 'bo-product--inactive': hint }" :title="hint">
    <span class="bo-thumb" :class="{ 'bo-thumb--service': product.kind === '服务' }" aria-hidden="true">
      <span v-if="accessoryPosition" class="ds-accessory-photo" :style="{ backgroundPosition: accessoryPosition }"></span>
      <img v-else-if="photo" :src="photo" alt="" draggable="false">
      <t-icon v-else :name="product.icon || 'component-grid'" />
    </span>
    <div class="bo-copy">
      <button v-if="isStockProduct(product)" type="button" class="bh-detail-link bo-name" :title="hint || product.name"
        @click="$emit('detail', product)">{{ product.name }}</button>
      <span v-else class="bo-name" :title="hint || product.name">{{ product.name }}</span>
      <span v-if="meta" class="bo-meta">{{ meta }}</span>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { isStockProduct, unavailableHint, type Product } from '../fixtures';
import { stockDetailFixture } from '../stockDetailFixture';
const props = withDefaults(defineProps<{ product: Product; large?: boolean; accessoryPhotos?: boolean; secondary?: 'spec' | 'spec-only' | 'none' }>(), { secondary: 'spec' });
defineEmits<{ detail: [product: Product] }>();
const detail = computed(() => isStockProduct(props.product) ? stockDetailFixture(props.product)?.information : undefined);
const photo = computed(() => props.large
  ? detail.value?.imageUrls.at(-1) || props.product.image
  : props.product.image || detail.value?.imageUrls[0]);
const hint = computed(() => unavailableHint(props.product));
const accessoryFrames = ['720016', '810032', '720041', '720042', '720043', '720044', '720045', '720046', '720028'];
const accessoryPosition = computed(() => {
  if (!props.accessoryPhotos) return '';
  const cell = accessoryFrames.indexOf(props.product.id);
  return cell < 0 ? '' : (cell % 3) * 50 + '% ' + Math.floor(cell / 3) * 50 + '%';
});
const meta = computed(() => {
  if (props.secondary === 'none') return '';
  const fallback = props.secondary === 'spec-only' ? '' : 'ID ' + props.product.id;
  if (!detail.value) return fallback;
  const specs = detail.value.skus.map(sku => sku.label).filter(label => label && label !== '默认规格');
  return [detail.value.attributes[0]?.value, specs.join(' / ')].filter(Boolean).join(' · ') || fallback;
});
</script>
