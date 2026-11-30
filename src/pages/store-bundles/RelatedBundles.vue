<template>
  <t-card title="关联组合套装" size="small">
    <t-loading v-if="loading" size="small" />
    <t-alert v-else-if="error" theme="error" :message="error"
      ><template #operation><t-link @click="load">重试</t-link></template></t-alert
    >
    <p v-else-if="!bundles.length" class="empty">暂无关联套装</p>
    <ul v-else class="related-bundles">
      <li v-for="bundle in bundles" :key="bundle.id">
        <span v-for="{ product, quantity } in bundle.members" :key="product.id" class="member">
          <t-tag v-if="product.sourceStatus === '已售完' || unavailableState(product)" theme="warning" size="small">{{
            unavailableState(product) || '已售完'
          }}</t-tag>
          {{ product.name }} ×{{ quantity }}
        </span>
      </li>
    </ul>
  </t-card>
</template>
<script setup lang="ts">
import { ref, shallowRef, watch, onBeforeUnmount } from 'vue';
import { getSafeErrorMessage } from '@/components/foundation/feedback/adminFeedback';
import { relatedBundles } from './api';
import { unavailableState, type Bundle } from './bundleModel';
const props = defineProps<{ type: string; id: number }>();
const bundles = shallowRef<Bundle[]>([]),
  loading = ref(true),
  error = ref('');
let generation = 0;
async function load() {
  const current = ++generation;
  loading.value = true;
  error.value = '';
  bundles.value = [];
  try {
    const result = await relatedBundles(props.type, props.id);
    if (current === generation) bundles.value = result;
  } catch (e) {
    if (current === generation) error.value = getSafeErrorMessage(e, '关联套装加载失败');
  } finally {
    if (current === generation) loading.value = false;
  }
}
watch(() => [props.type, props.id], load, { immediate: true });
onBeforeUnmount(() => generation++);
</script>
<style scoped>
.related-bundles {
  list-style: none;
  margin: 0;
  padding: 0;
}
.related-bundles li {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
  padding: 12px 0;
  border-bottom: 1px solid var(--td-border-level-1-color);
}
.related-bundles li:last-child {
  border-bottom: 0;
}
.member {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.empty {
  color: var(--td-text-color-placeholder);
}
</style>
