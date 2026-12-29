<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import PriceSourceToggle from '@/pages/finished-stock/management/components/PriceSourceToggle.vue';
import SpecPriceInput from '@/pages/finished-stock/management/components/SpecPriceInput.vue';
import { automatic, updatePrice, money, type Spec, type Level } from './fixtures';
const props = withDefaults(defineProps<{
  row: Spec; level: Level; coefficient?: boolean; expanded?: boolean; stacked?: boolean; focusMissing?: boolean;
}>(), { coefficient: true });
const price = computed(() => props.row.prices[props.level.key]);
const editing = ref(false);
const input = ref<HTMLElement>();
const editable = ref(!price.value.amount);
async function enterPrice() {
  editable.value = true;
  await nextTick();
  input.value?.querySelector('input')?.focus();
}
function change(field: 'amount' | 'rate', value: string) {
  updatePrice(props.row, props.level, field, value);
}
function changeSource() {
  if (price.value.source === 'auto') price.value.source = 'manual';
  else automatic(props.row, props.level);
}
</script>

<template>
  <div class="price-field" :class="{ expanded, stacked, 'without-rate': !coefficient }"
    :data-price="row.id + '-' + level.key" :data-missing="!price.amount || undefined">
    <template v-if="coefficient">
      <SpecPriceInput v-if="expanded" v-model="price.rate" form-layout optional :submitted="false"
        label="系数" placeholder="请输入系数" @change="change('rate', $event)" />
      <t-popup v-else v-model:visible="editing" trigger="click" placement="top" :show-arrow="true">
        <t-link class="rate" :theme="editing ? 'primary' : !price.amount ? 'warning' : 'default'"
          :aria-label="level.label + '系数 ' + (price.rate || '待填写')" title="修改系数">
          {{ price.rate ? (stacked ? '系数 ' : '× ') + price.rate : stacked ? '待定价' : '系数' }}
        </t-link>
        <template #content>
          <div class="rate-popup" @keydown.enter="editing = false">
            <span>{{ level.label }}系数</span>
            <SpecPriceInput v-model="price.rate" form-layout optional :submitted="false" label="系数"
              placeholder="请输入系数" @change="change('rate', $event)" />
          </div>
        </template>
      </t-popup>
    </template>
    <div ref="input" class="amount">
      <t-link v-if="focusMissing && !editable && price.amount" class="priced-value" theme="default"
        :aria-label="'修改' + level.label + ' ' + price.amount" @click="enterPrice">{{ money(price.amount) }}</t-link>
      <SpecPriceInput v-else v-model="price.amount" form-layout optional :submitted="false"
        :status="!price.amount ? 'warning' : undefined"
        label="价格" placeholder="请输入价格" @change="change('amount', $event)" />
    </div>
    <PriceSourceToggle :source="price.source" available @toggle="changeSource" />
  </div>
</template>

<style scoped>
.price-field {
  display: grid;
  grid-template-columns: 52px minmax(96px, 1fr) 22px;
  gap: 8px;
  align-items: center;
  margin-inline: auto;
  max-width: 260px;
  font-variant-numeric: tabular-nums;
}
.price-field.expanded { grid-template-columns: minmax(84px, 5fr) minmax(100px, 7fr) 22px; max-width: none; gap: 14px; }
.price-field.without-rate { grid-template-columns: minmax(96px, 1fr) 22px; }
.amount { min-width: 0; display: flex; align-items: center; min-height: 32px; }
.priced-value { margin-inline: auto; font: var(--td-font-mark-medium); }
.price-field.stacked {
  grid-template-columns: minmax(96px, 1fr) 22px;
  grid-template-rows: auto auto;
  row-gap: 4px;
}
.stacked .rate { grid-area: 2 / 1 / 3 / -1; font: var(--td-font-body-small); justify-self: center; }
.rate { justify-self: end; white-space: nowrap; }
.rate-popup { display: flex; gap: 12px; align-items: center; white-space: nowrap; padding: 8px; }
.rate-popup > :last-child { width: 108px; }
</style>
