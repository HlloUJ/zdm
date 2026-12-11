<template>
  <ul class="cashier-specs" :class="{ 'cashier-specs--compact': compact }" :aria-label="selectable ? '商品规格' : '可售规格'">
    <li
      v-for="spec in specs"
      :key="spec.id"
      class="spec-card"
      :class="{ 'spec-card--selected': selected === spec.id, 'spec-card--in-order': orderSpecIds.has(spec.id) }"
      :data-catalog-spec="spec.id"
      :draggable="remaining(spec) > 0"
      :aria-disabled="remaining(spec) <= 0 ? true : undefined"
      :tabindex="!selectable && remaining(spec) > 0 ? 0 : undefined"
      :title="dragHint(spec)"
      @dragstart="$emit('drag-start', $event, spec)"
      @dragend="$emit('drag-end')"
      @keydown.enter.prevent="addOnEnter($event, spec)"
    >
      <span class="cashier-specs__identity">
        <span class="cashier-specs__handle">
          <CheckIcon v-if="orderSpecIds.has(spec.id)" class="cashier-specs__status" aria-hidden="true" />
          <DragMoveIcon v-else-if="remaining(spec) > 0" class="ds-grip" aria-hidden="true" />
        </span>
        <t-radio v-if="selectable" :value="spec.id" :disabled="remaining(spec) <= 0" :aria-label="specName(spec)" />
        <span class="cashier-specs__name" :title="compact ? specName(spec) : undefined">{{ specName(spec) }}</span>
      </span>
      <span v-if="!compact" class="bo-meta">
        <span v-if="orderSpecIds.has(spec.id)" class="cashier-specs__status">已选</span>
        <template v-else>
          <template v-if="spec.stock !== null && remaining(spec) > 0">库存 </template><span class="number">{{ stockLabel(spec) }}</span>
        </template>
      </span>
      <span class="cashier-specs__price">
        <small v-if="!compact" class="bo-meta">单价</small>
        <span class="number cashier-specs__amount">{{ money(spec.cents) }}</span>
        <small v-if="compact && orderSpecIds.has(spec.id)" class="cashier-specs__status">已选</small>
      </span>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { CheckIcon, DragMoveIcon } from 'tdesign-icons-vue-next';
import { money, specName, stockLabel, type Spec } from './model';

const props = defineProps<{
  specs: Spec[];
  remaining: (item: Spec) => number;
  orderSpecIds: ReadonlySet<string>;
  compact?: boolean;
  selectable?: boolean;
  selected?: string | null;
}>();
const emit = defineEmits<{
  'drag-start': [event: DragEvent, spec: Spec];
  'drag-end': [];
  add: [spec: Spec];
}>();

function dragHint(spec: Spec) {
  if (props.orderSpecIds.has(spec.id)) return '已选，可在右侧调整数量';
  if (props.remaining(spec) <= 0) return props.compact ? stockLabel(spec) : undefined;
  return props.selectable ? '拖到已选商品区可加入' : '拖入已选商品区或按 Enter 加入';
}

function addOnEnter(event: KeyboardEvent, spec: Spec) {
  if (!props.selectable && !event.repeat && props.remaining(spec) > 0) {
    emit('add', spec);
  }
}
</script>
