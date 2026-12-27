<template>
  <div v-if="hint" class="stock-hint" :class="{ 'stock-hint--warning': hint.warning }" role="status" title="">
    <t-tooltip
      v-model:visible="visible"
      placement="bottom-right"
      overlay-class-name="cashier-stock-tooltip"
      destroy-on-close
    >
      <template #content>
        <span class="stock-hint__detail"><span v-for="part in hint.detail" :key="part">{{ part }}</span></span>
      </template>
      <span
        class="stock-hint__trigger" tabindex="0" :aria-label="hint.label + '，' + hint.detail.join('')"
        @focus="visible = true" @blur="visible = false" @keydown.esc.stop="visible = false"
      >
        <component :is="hint.icon" aria-hidden="true" />
        <span>{{ hint.label }}</span>
      </span>
    </t-tooltip>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { ErrorCircleIcon, InfoCircleIcon, TimeIcon } from 'tdesign-icons-vue-next';

const props = defineProps<{ quantity: number; stock: number | null; allowOversell?: boolean }>();
const visible = ref(false);
const oversellDetail = ['该商品允许超卖，但超出部分需要采购，', '可能影响发货时效，请与客户确认后下单！'];
const missingDetail = ['该商品允许超卖，但目前无货，', '供应链正在抓紧采购，可能影响发货时效，', '请与客户确认后下单！'];

const hint = computed(() => {
  const { quantity, stock, allowOversell } = props;
  if (stock == null || quantity < stock) return null;
  if (stock === 0 && allowOversell) {
    return { label: '缺货', icon: TimeIcon, warning: true, detail: missingDetail };
  }
  if (quantity === stock) {
    return {
      label: '已达可售数', icon: InfoCircleIcon, warning: false,
      detail: allowOversell ? oversellDetail : ['该商品不允许超卖'],
    };
  }
  return allowOversell
    ? { label: '已超可售数', icon: ErrorCircleIcon, warning: true, detail: oversellDetail }
    : null;
});
</script>

<style scoped>
.stock-hint {
  grid-column: 2;
  justify-self: end;
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.stock-hint__trigger {
  display: flex;
  gap: var(--td-comp-margin-xs);
  align-items: center;
  cursor: help;
}
.stock-hint .t-icon { flex: none; width: 1.16em; height: 1.16em; }
.stock-hint--warning { color: var(--td-warning-color-7); }
.stock-hint__detail {
  display: grid;
  max-inline-size: min(20em, 100vw - 4rem);
  text-wrap: balance;
}
</style>
