<template>
  <form id="cashier-manual-entry" class="manual-entry" aria-labelledby="cashier-manual-heading" @submit.prevent="submit">
    <h3 id="cashier-manual-heading">手动添加商品</h3>
    <div class="manual-entry__fields">
      <div class="manual-entry__field manual-entry__field--wide">
        <span>商品类型</span>
        <t-radio-group
          :value="kind"
          :options="kinds"
          aria-label="商品类型"
          @change="setKind"
        />
      </div>
      <label class="manual-entry__field">
        <span>{{ nameLabel }}</span>
        <t-input v-model="name" :placeholder="'请输入' + nameLabel" autofocus />
      </label>
      <label class="manual-entry__field">
        <span>{{ specificationLabel }} <small>选填</small></span>
        <t-input v-model="specification" :placeholder="'请输入' + specificationLabel" />
      </label>
      <label class="manual-entry__field">
        <span>数量</span>
        <t-input-number v-model="quantity" theme="normal" :min="1" :step="1" :decimal-places="0" />
      </label>
      <label class="manual-entry__field">
        <span>计价单位</span>
        <t-input v-model="unit" placeholder="请输入计价单位" />
      </label>
      <label class="manual-entry__field">
        <span>单价（元）</span>
        <t-input
          v-model="price"
          placeholder="请输入单价"
          inputmode="decimal"
          :status="price.trim() && cents === null ? 'error' : 'default'"
          :tips="price.trim() && cents === null ? '请输入有效金额，最多保留两位小数' : undefined"
        />
      </label>
    </div>
    <div class="manual-entry__actions">
      <t-button theme="default" variant="text" @click="$emit('cancel')">取消</t-button>
      <t-button type="submit" :disabled="!canSubmit">加入已选商品</t-button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { ManualEntry, ProductKind } from './model';

const emit = defineEmits<{ add: [entry: ManualEntry]; cancel: [] }>();
const kinds: { label: string; value: ProductKind }[] = [
  { label: '成品现货', value: '成品' },
  { label: '配件', value: '配件' },
  { label: '服务', value: '服务' },
];
const kind = ref<ProductKind>('成品');
const name = ref('');
const specification = ref('');
const quantity = ref<string | number>(1);
const unit = ref('件');
const price = ref('');
const nameLabel = computed(() => kind.value === '服务' ? '服务名称' : '商品名称');
const specificationLabel = computed(() => kind.value === '服务' ? '服务内容' : '规格');
const cents = computed(() => {
  const value = price.value.trim();
  if (!/^\d+(?:\.\d{0,2})?$/.test(value)) return null;
  const [yuan, fraction = ''] = value.split('.');
  const amount = Number(yuan) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(amount) ? amount : null;
});
const canSubmit = computed(() => {
  const count = Number(quantity.value);
  return Boolean(name.value.trim() && unit.value.trim()) && cents.value !== null
    && Number.isSafeInteger(count) && count >= 1 && Number.isSafeInteger(cents.value * count);
});

function setKind(value: unknown) {
  const option = kinds.find((item) => item.value === value);
  if (!option) return;
  if (unit.value === (kind.value === '服务' ? '次' : '件')) unit.value = option.value === '服务' ? '次' : '件';
  kind.value = option.value;
}

function submit() {
  if (!canSubmit.value || cents.value === null) return;
  emit('add', {
    kind: kind.value,
    name: name.value.trim(),
    specification: specification.value.trim(),
    unit: unit.value.trim(),
    quantity: Number(quantity.value),
    cents: cents.value,
  });
}
</script>
