<template>
  <ul class="cashier-specs" aria-label="商品规格">
    <li
      v-for="spec in specs"
      :key="spec.id"
      class="spec-card"
      :class="{ 'spec-card--in-order': orderSpecIds.has(spec.id) }"
      :data-catalog-spec="spec.id"
      :draggable="canAddSpec(spec)"
      :aria-disabled="!canAddSpec(spec) ? true : undefined"
      :tabindex="canAddSpec(spec) ? 0 : undefined"
      :title="dragHint(spec)"
      @dragstart="$emit('drag-start', $event, spec)"
      @dragend="$emit('drag-end')"
      @keydown.enter.prevent="addOnEnter($event, spec)"
    >
      <img v-if="spec.specImageUrl" class="cashier-specs__image" :src="spec.specImageUrl" alt="" draggable="false" />
      <span class="cashier-specs__identity">
        <span class="cashier-specs__handle">
          <CheckIcon v-if="orderSpecIds.has(spec.id)" class="cashier-specs__status" aria-hidden="true" />
          <DragMoveIcon v-else-if="canAddSpec(spec)" class="ds-grip" aria-hidden="true" />
        </span>
        <span class="cashier-specs__name" :title="specName(spec)">{{ specName(spec) }}</span>
      </span>
      <span class="cashier-specs__price">
        <span class="number cashier-specs__amount">{{ spec.cents == null ? '—' : money(spec.cents) }}</span>
        <span v-if="spec.stock === 0 && !spec.allowOversell"> 不可售</span>
      </span>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { CheckIcon, DragMoveIcon } from 'tdesign-icons-vue-next';
import { money, specName, type Spec } from './model';

const props = defineProps<{
  specs: Spec[];
  canAddSpec: (item: Spec) => boolean;
  orderSpecIds: ReadonlySet<string>;
}>();
const emit = defineEmits<{
  'drag-start': [event: DragEvent, spec: Spec];
  'drag-end': [];
  add: [spec: Spec];
}>();

function dragHint(spec: Spec) {
  if (props.orderSpecIds.has(spec.id)) return '已选，可在右侧调整数量';
  return props.canAddSpec(spec) ? '拖入已选商品区或按 Enter 加入' : '该规格已不可售';
}

function addOnEnter(event: KeyboardEvent, spec: Spec) {
  if (!event.repeat && props.canAddSpec(spec)) {
    emit('add', spec);
  }
}
</script>
