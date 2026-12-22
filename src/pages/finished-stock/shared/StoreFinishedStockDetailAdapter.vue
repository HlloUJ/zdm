<template>
  <ProductDetail
    :product="detail"
    :editor-layout="editorLayout"
    :attribute-names="attributeNames"
    :store-level-name="product.storeLevelName || undefined"
    :drawer-layout="!editorLayout"
    operations
    store-mode
    @preview="(media, type) => (preview = { url: media.url, kind: type })"
  >
    <template v-if="$slots['basic-extra']" #basic-extra><slot name="basic-extra" /></template>
    <template v-if="$slots.sales" #sales="slotProps"><slot name="sales" v-bind="slotProps" /></template>
    <template v-if="$slots.sale" #sale="slotProps"><slot name="sale" v-bind="slotProps" /></template>
  </ProductDetail>
  <AdminMediaPreviewDialog
    :visible="Boolean(preview)"
    header="商品媒体"
    attach="body"
    @close="preview = null"
    @update:visible="!$event && (preview = null)"
  >
    <img v-if="preview?.kind === 'image'" :src="preview.url" alt="商品图片" />
    <video
      v-if="preview?.kind === 'video'"
      :src="preview.url"
      controls
      autoplay
      playsinline
      aria-label="商品视频播放器"
      class="product-video-preview"
    />
  </AdminMediaPreviewDialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { AdminMediaPreviewDialog } from '@/components/foundation';
import ProductDetail from '../management/components/ProductDetail.vue';
import type { StoreFinishedProduct } from '@/services/storeFinishedStock';
import type { FinishedProductGuidePrice, FinishedProductVariant } from '@/services/finishedProducts';
import type { CatalogSpecTask } from '@/services/catalogSpecChanges';
import { dimensionsWithRemovedSpecs, mergeRemovedSpecRows, visibleSalesSpecRows } from './inlineRemovedSpecs';

const props = defineProps<{ product: StoreFinishedProduct; editorLayout?: boolean; removedSpecs?: CatalogSpecTask[] }>();
const preview = ref<{ url: string; kind: 'image' | 'video' } | null>(null);
const removedSpecs = computed(() => props.editorLayout ? props.removedSpecs ?? [] : []);
const attributeNames = computed(() => ({
  ...Object.assign({}, ...removedSpecs.value.map((task) => task.snapshot?.attributeNames)),
  ...Object.fromEntries([
    ...props.product.specDimensions.map((item) => [item.key, item.name]),
    ...props.product.attributes.map((item) => [`attribute_${item.attributeId}`, item.attributeName]),
  ]),
  ...props.product.attributeNames,
}));
const displayDimensions = computed(() => dimensionsWithRemovedSpecs(props.product.specDimensions, removedSpecs.value, true));
const displayVariants = computed(() => {
  const active = props.product.skus.map((sku): FinishedProductVariant => ({
    id: sku.skuId,
    variantLabel: sku.label,
    displayMode: sku.displayMode || 'single',
    salesAttributes: sku.salesAttributes,
    specGroupIds: sku.specGroupIds,
    specImage: sku.specImage,
    material: sku.material,
    lengthValue: sku.lengthValue,
    color: sku.color,
    sizeValue: sku.sizeValue,
    stock: sku.stock,
    costPrice: sku.costPrice ?? undefined,
  }));
  const historical = removedSpecs.value.map((task): FinishedProductVariant => {
    const variant = task.snapshot?.variant;
    return {
      id: task.skuId,
      variantLabel: variant?.variantLabel ?? String(task.skuId),
      displayMode: variant?.displayMode ?? (task.snapshot?.dimensions?.length ? 'layered' : 'single'),
      salesAttributes: variant?.salesAttributes,
      specGroupIds: variant?.specGroupIds,
      material: variant?.material ?? variant?.salesAttributes?.material,
      lengthValue: variant?.lengthValue ?? variant?.salesAttributes?.length,
      color: variant?.color ?? variant?.salesAttributes?.color,
      sizeValue: variant?.sizeValue ?? variant?.salesAttributes?.size,
      stock: variant?.stock ?? 0,
      costPrice: task.snapshot?.tiers?.[0]?.price ?? variant?.costPrice ?? undefined,
    };
  });
  const history = new Map(removedSpecs.value.map((task) => [task.skuId, task]));
  const rows = mergeRemovedSpecRows(
    active, historical, (variant) => variant.id, (variant) => variant.id == null ? undefined : history.get(variant.id)?.snapshot,
  );
  const fields = rows[0]?.displayMode === 'layered' ? displayDimensions.value : [];
  return visibleSalesSpecRows(rows, (variant) => {
    const archive = variant.id == null ? undefined : history.get(variant.id);
    return {
      skuId: variant.id,
      removed: archive?.handled,
      dimensions: fields.map((field) => variant.salesAttributes?.[field.key]),
      groupIds: fields.map((field) => variant.specGroupIds?.[field.key]),
      firstGroupSkuIds: archive?.snapshot?.firstGroupSkuIds,
      removalFirstGroupIndex: fields.findIndex((field) => field.key === archive?.snapshot?.dimensions?.[0]?.key),
      peerSkuIds: archive?.snapshot?.peerSkuIds,
      removalLeafIndex: fields.findIndex((field) => field.key === archive?.snapshot?.dimensions?.at(-1)?.key),
    };
  });
});
const detail = computed(() => ({
  id: props.product.productId,
  name: props.product.name,
  code: props.product.merchantCode,
  category: props.product.categoryName || '',
  stock: props.product.totalStock,
  publisherType: '',
  status: props.product.effectiveStatus,
  sourceUnavailable: props.product.sourceUnavailable,
  sourceMessage: props.product.sourceMessage,
  createdByName: '',
  image: props.product.imageUrl || '',
  mainImageUrls: props.product.imageUrls,
  videoUrl: props.product.videoUrl,
  detail: props.product.detail || '',
  attributes: props.product.attributes,
  attributeDisplayOrder: props.product.attributeDisplayOrder,
  specDimensions: displayDimensions.value,
  variants: displayVariants.value,
  guidePrices: [
    ...props.product.skus.flatMap((sku): FinishedProductGuidePrice[] =>
      sku.guidePrice == null
        ? []
        : [{
            skuId: sku.skuId,
            price: sku.guidePrice,
            priceCoefficient: 0,
            costPrice: sku.costPrice ?? 0,
          }],
    ),
    ...removedSpecs.value.flatMap((task) => task.snapshot?.guide?.price == null
      ? []
      : [{ skuId: task.skuId, price: task.snapshot.guide.price }]),
  ],
  salePrices: props.product.skus.map((sku) => ({ skuId: sku.skuId, price: sku.salePrice, mode: sku.priceMode })),
}));
</script>
