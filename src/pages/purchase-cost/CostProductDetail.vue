<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue';
import AdminMediaPreviewDialog from '@/components/foundation/AdminMediaPreviewDialog.vue';
import { getSafeErrorMessage } from '@/components/foundation/feedback/adminFeedback';
import ProductDetailDrawer from '@/components/product-detail/ProductDetailDrawer.vue';
import CatalogProduct from '@/pages/finished-stock/pricing/SheetProductDetail.vue';
import SlabProduct from '@/pages/slab/pricing/SheetProductDetail.vue';
import type { CostKind } from '@/services/purchaseCostPages';
import { getCostDetail, type CostDetail } from '@/services/purchaseCosts';
import { SessionExpiredError } from '@/services/http';
import type { Item } from './costRows';

const props = defineProps<{ kind: CostKind; item?: Item }>();
defineEmits<{ close: [] }>();
const detail = shallowRef<CostDetail>();
const preview = ref<{ url: string; title: string; video?: boolean }>();
const error = ref('');

watch(() => props.item, async (item, _, cleanup) => {
  detail.value = undefined;
  preview.value = undefined;
  error.value = '';
  if (!item) return;
  const controller = new AbortController();
  cleanup(() => controller.abort());
  try {
    const result = await getCostDetail(props.kind, item, controller.signal);
    if (!controller.signal.aborted) detail.value = result;
  } catch (cause) {
    if (controller.signal.aborted || cause instanceof SessionExpiredError) return;
    error.value = getSafeErrorMessage(cause, '商品详情加载失败，请稍后重试');
  }
}, { immediate: true });
</script>

<template>
  <ProductDetailDrawer :visible="!!item" :previewing="!!preview" @close="$emit('close')">
    <t-alert v-if="error" theme="error" :message="error" />
    <t-loading v-else-if="item && !detail" text="加载中…" />
    <SlabProduct v-else-if="detail && 'slab' in detail" :slab="detail.slab" @preview="preview = $event" />
    <CatalogProduct v-else-if="detail" :row="detail" :labels="detail.labels" @preview="preview = $event" />
  </ProductDetailDrawer>
  <AdminMediaPreviewDialog :visible="!!preview" :header="preview?.title ?? ''"
    @update:visible="v => { if (!v) preview = undefined }">
    <div v-if="preview" class="zdm-media-preview__group">
      <video v-if="preview.video" :src="preview.url" controls playsinline />
      <img v-else :src="preview.url" :alt="preview.title" />
    </div>
  </AdminMediaPreviewDialog>
</template>
