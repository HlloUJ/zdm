<template>
  <ul class="cashier-specs" aria-label="商品规格">
    <li
      v-for="spec in specs"
      :key="spec.id"
      class="spec-card"
      :class="{
        'spec-card--in-order': orderSpecIds.has(spec.id),
        'spec-card--unavailable': spec.stock === 0 && !spec.allowOversell,
      }"
      :data-catalog-spec="spec.id"
      :draggable="canAddSpec(spec)"
      :aria-disabled="!canAddSpec(spec) ? true : undefined"
      :tabindex="canAddSpec(spec) ? 0 : undefined"
      :title="dragHint(spec)"
      @dragstart="canAddSpec(spec) ? $emit('drag-start', $event, spec) : $event.preventDefault()"
      @dragend="$emit('drag-end')"
      @keydown.enter.prevent="!$event.repeat && canAddSpec(spec) && $emit('add', spec)"
    >
      <img v-if="spec.specImageUrl" class="cashier-specs__image" :src="spec.specImageUrl" alt="" draggable="false" />
      <span class="cashier-specs__identity">
        <span class="cashier-specs__handle">
          <CheckIcon v-if="orderSpecIds.has(spec.id)" class="cashier-specs__status" aria-hidden="true" />
          <DragMoveIcon v-else-if="canAddSpec(spec)" class="ds-grip" aria-hidden="true" />
          <MinusCircleIcon v-else-if="spec.stock === 0" aria-hidden="true" />
        </span>
        <span class="cashier-specs__name" :title="specName(spec)">{{ specName(spec) }}</span>
      </span>
      <span class="cashier-specs__price" :class="{ 'stock-price': spec.stock === 0 }">
        <span class="number cashier-specs__amount" :title="spec.cents == null ? undefined : money(spec.cents)">
          {{ spec.cents == null ? '—' : money(spec.cents) }}
        </span>
        <template v-if="spec.stock === 0">
          <span v-if="spec.allowOversell" class="stock-label stock-tag"><TimeIcon aria-hidden="true" />缺货</span>
          <span v-else class="stock-label stock-unavailable"><LockOnIcon aria-hidden="true" />不可售</span>
        </template>
      </span>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { CheckIcon, DragMoveIcon, LockOnIcon, MinusCircleIcon, TimeIcon } from 'tdesign-icons-vue-next';
import { money, specName, type Spec } from '@/pages/order/sales/cashier/model';

const props = defineProps<{
  specs: Spec[];
  canAddSpec: (item: Spec) => boolean;
  orderSpecIds: ReadonlySet<string>;
}>();
defineEmits<{
  'drag-start': [event: DragEvent, spec: Spec];
  'drag-end': [];
  add: [spec: Spec];
}>();

function dragHint(spec: Spec) {
  if (props.orderSpecIds.has(spec.id)) return '已选，可在右侧调整数量';
  return props.canAddSpec(spec) ? '拖入已选商品区或按 Enter 加入' : '该规格已不可售';
}
</script>

<style scoped>
.spec-card--unavailable {
  color: var(--td-text-color-disabled);
  cursor: not-allowed;
}
.spec-card--unavailable .cashier-specs__price { color: inherit; }
.spec-card--unavailable .cashier-specs__image { filter: grayscale(1); opacity: .5; }
.stock-price {
  container: stock-price / inline-size;
  min-width: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--td-comp-margin-xs);
  block-size: var(--td-line-height-body-small);
  padding-inline-start: clamp(0px, 100% - 9.5em, calc(16px + var(--td-comp-margin-xxs)));
}
.stock-price .cashier-specs__amount {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.stock-label {
  display: inline-flex;
  align-items: center;
  gap: var(--td-comp-margin-xxs);
  flex: none;
  white-space: nowrap;
  font: var(--td-font-mark-small);
}
.stock-label .t-icon { width: 1.1em; height: 1.1em; }
.stock-tag { color: var(--td-warning-color-7); }
.stock-unavailable { color: var(--td-text-color-secondary); }
@container stock-price (max-width: 9.25em) {
  .stock-unavailable .t-icon { display: none; }
}
</style>
