<template>
  <div class="spec-actions" :class="'spec-actions--' + mode">
    <div class="spec-actions__price">
      <span>单价</span>
      <strong v-if="spec" class="number">{{ money(spec.cents) }}</strong>
      <span v-else class="price-unset">—</span>
    </div>
    <div class="spec-actions__controls">
      <div class="spec-quantity">
        <span>数量</span>
        <t-input-number
          :model-value="quantity"
          :min="1"
          :max="Math.max(1, remaining)"
          :step="1"
          :decimal-places="0"
          :disabled="!spec || remaining < 2"
          align="center"
          aria-label="本次加入数量"
          @change="changeQuantity"
        />
      </div>
      <t-button :disabled="!spec || remaining === 0" @click="$emit('add')">
        <template #icon><AddIcon /></template>加入已选商品
      </t-button>
      <t-button v-if="mode === 'drawer'" theme="default" @click="$emit('cancel')">取消</t-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { AddIcon } from 'tdesign-icons-vue-next';
import { money, type Spec } from './model';
const props = defineProps<{ spec?: Spec; remaining: number; mode: 'inline' | 'column' | 'drop' | 'drawer' }>();
const quantity = defineModel<number>({ required: true });
defineEmits<{ add: []; cancel: [] }>();

function changeQuantity(value: string | number) {
  const amount = Number(value);
  if (Number.isInteger(amount) && amount > 0) quantity.value = Math.min(amount, Math.max(1, props.remaining));
}
</script>
