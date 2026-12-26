<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { SaveIcon } from 'tdesign-icons-vue-next';
import { levels, styles, sizes, updatePrice, type Spec } from './fixtures';
import SpecPriceInput from '@/pages/finished-stock/management/components/SpecPriceInput.vue';
import { isValidSpecPriceNumber } from '@/pages/finished-stock/management/priceValidation';
import { formConfirmationText } from '@/components/foundation/actions/confirmation';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
const props = defineProps<{ rows: Spec[] }>();
const emit = defineEmits<{ close: [] }>();
const chosenStyle = ref<number[]>([]);
const chosenSize = ref<string[]>([]);
const fields = reactive(levels.map(() => ({ rate: '', amount: '' })));
const matches = computed(() => props.rows.filter(row =>
  (!chosenStyle.value.length || chosenStyle.value.includes(row.style.id)) &&
  (!chosenSize.value.length || chosenSize.value.includes(row.size))));
const ready = computed(() => fields.some(f => f.rate || f.amount) && fields.every(f =>
  (!f.rate || isValidSpecPriceNumber(f.rate)) && (!f.amount || isValidSpecPriceNumber(f.amount))));
function fill() {
  if (!ready.value) return;
  for (const row of matches.value) levels.forEach((level, i) => {
    const field = fields[i].rate ? 'rate' : 'amount';
    const value = fields[i][field];
    if (value) updatePrice(row, level, field, value);
  });
  emit('close');
}
</script>

<template>
  <t-drawer visible header="批量填写商品规格价格" size="min(820px, 100%)" placement="right" @close="emit('close')">
    <div class="batch-fill-panel">
      <h3>选择批量范围</h3>
      <p>未选择属性值时默认填充全部规格</p>
      <t-form label-width="100px" label-align="left" :data="{}">
        <t-form-item label="桌架款式">
          <t-checkbox-group v-model="chosenStyle">
            <t-checkbox v-for="item in styles" :key="item.id" :value="item.id">{{ item.name }}</t-checkbox>
          </t-checkbox-group>
        </t-form-item>
        <t-form-item label="尺寸 (mm)">
          <t-checkbox-group v-model="chosenSize">
            <t-checkbox v-for="size in sizes" :key="size" :value="size">{{ size }}</t-checkbox>
          </t-checkbox-group>
        </t-form-item>
      </t-form>
      <p>已匹配 {{ matches.length }} 个规格</p>
      <h3>填写价格</h3>
      <p>系数与价格任选一项，留空的字段不会覆盖原规格数据。</p>
      <t-form label-width="100px" label-align="left" :data="{}">
        <t-form-item v-for="(level,i) in levels" :key="level.key" :label="level.label">
          <div class="fill-pair">
            <SpecPriceInput v-model="fields[i].rate" form-layout optional :submitted="false"
              :disabled="!!fields[i].amount" label="系数" placeholder="请输入系数" />
            <SpecPriceInput v-model="fields[i].amount" form-layout optional :submitted="false"
              :disabled="!!fields[i].rate" label="价格" placeholder="请输入价格" />
          </div>
        </t-form-item>
      </t-form>
    </div>
    <template #footer>
      <div class="actions">
        <t-button :theme="buttonTheme('save')" :disabled="!ready" @click="fill">
          <template #icon><SaveIcon /></template>{{ formConfirmationText('edit') }}
        </t-button>
        <t-button :theme="buttonTheme('cancel')" @click="emit('close')">取消</t-button>
      </div>
    </template>
  </t-drawer>
</template>
<style scoped>
h3 { font: var(--td-font-title-large); font-weight: 400; color: var(--td-text-color-primary); }
.fill-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; }
.actions { display: flex; gap: 8px; }
</style>
