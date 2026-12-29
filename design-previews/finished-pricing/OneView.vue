<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ChevronLeftIcon, ChevronRightIcon } from 'tdesign-icons-vue-next';
import PriceField from './PriceField.vue';
import Photo from './Photo.vue';
import { levels, type Spec, money, unfilled } from './fixtures';

const props = defineProps<{ rows: Spec[] }>();
defineEmits<{ zoom: [item: Spec['style']] }>();
const currentId = ref(2);
const selected = computed(() => props.rows.find(r => r.id === currentId.value) || props.rows[0]);
const index = computed(() => props.rows.indexOf(selected.value));
const list = ref<HTMLElement>();
function select(id: number) {
  currentId.value = id;
  list.value?.querySelector('[data-sku="' + id + '"]')?.scrollIntoView({ block: 'nearest' });
}
watch(() => props.rows, rows => {
  if (!rows.some(row => row.id === currentId.value) && rows.length) currentId.value = rows[0].id;
});
</script>
<template>
  <div v-if="selected" class="split">
    <div ref="list" class="sku-list" role="group" aria-label="选择销售规格">
      <button v-for="item in rows" :key="item.id" type="button" :data-sku="item.id"
        :aria-pressed="item.id === selected.id" @click="select(item.id)">
        <img :src="item.style.image" alt="" />
        <span class="sku-label">
          <strong>{{ item.style.name }}</strong>
          <span>{{ item.size }} mm</span>
        </span>
        <span class="price-status">
          <t-tag v-if="item.pending && unfilled(item)" size="small" variant="light" theme="warning">待定价</t-tag>
          <span v-else>{{ item.pending ? '已补齐' : '已定价' }}</span>
          <span>成本 {{ money(item.cost) }}</span>
        </span>
      </button>
    </div>
    <section class="work">
      <div class="photo-row">
        <Photo :item="selected.style" class="item-photo" @zoom="$emit('zoom', $event)" />
        <div class="facts">
          <h3>{{ selected.style.name }}桌架</h3>
          <span>{{ selected.size }} mm　·　数量 {{ selected.quantity }}</span>
          <span>成本价　<strong>¥ {{ money(selected.cost) }}</strong></span>
        </div>
        <div class="stepper">
          <t-button theme="default" variant="outline" :disabled="!index" aria-label="上一个规格"
            @click="select(rows[index - 1].id)"><template #icon><ChevronLeftIcon /></template></t-button>
          <span>{{ index + 1 }} / {{ rows.length }}</span>
          <t-button theme="default" variant="outline" :disabled="index >= rows.length - 1" aria-label="下一个规格"
            @click="select(rows[index + 1].id)"><template #icon><ChevronRightIcon /></template></t-button>
        </div>
      </div>
      <div class="price-line fields-title">
        <span>价格类型</span>
        <div class="pair"><span>系数</span><span>价格</span></div>
        <span>与成本价差</span>
      </div>
      <div v-for="level in levels" :key="level.key" class="price-line">
        <strong>{{ level.label }}</strong>
        <PriceField :row="selected" :level="level" expanded />
        <span v-if="selected.prices[level.key].amount">{{ money(Number(selected.prices[level.key].amount) - selected.cost) }}</span>
        <span v-else>—</span>
      </div>
    </section>
  </div>
</template>
<style scoped>
.split { display: grid; grid-template-columns: minmax(290px, 29%) minmax(0,1fr); gap: 32px; font-variant-numeric: tabular-nums; }
.sku-list { max-height: max(432px, calc(100dvh - 490px - var(--review-height, 0px))); overflow-y: auto; border-right: 1px solid var(--td-component-stroke); padding-right: 16px; }
.sku-list button {
  width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px;
  color: var(--td-text-color-secondary); background: transparent; border: 0; cursor: pointer;
  font: var(--td-font-body-medium); text-align: left; border-radius: var(--td-radius-medium);
}
.sku-list button:hover { background: var(--td-bg-color-container-hover); }
.sku-list button[aria-pressed=true] { background: var(--td-brand-color-light); }
.sku-list button[aria-pressed=true] strong { color: var(--td-brand-color); }
.sku-list img { width: 52px; height: 52px; object-fit: cover; border-radius: var(--td-radius-default); }
.sku-label, .price-status { display: grid; gap: 4px; white-space: nowrap; }
.price-status { margin-left: auto; justify-items: end; font: var(--td-font-body-small); }
.photo-row { display: flex; gap: 22px; margin-bottom: 28px; }
.item-photo { width: 176px; height: 136px; }
.facts { display: grid; align-content: center; gap: 10px; }
.facts h3 { font: var(--td-font-title-large); color: var(--td-text-color-primary); }
strong { font: var(--td-font-mark-medium); color: var(--td-text-color-primary); }
.facts strong { font: var(--td-font-title-medium); }
.stepper { margin-left: auto; display: flex; align-items: center; align-self: flex-start; gap: 12px; }
.price-line { display: grid; grid-template-columns: minmax(92px, 1fr) minmax(240px, 3fr) minmax(114px, 1fr); align-items: center;
  gap: 18px; padding: 20px 16px; border-bottom: 1px solid var(--td-component-stroke); }
.price-line > :last-child { text-align: right; }
.fields-title { padding-block: 12px; background: var(--td-bg-color-secondarycontainer); }
.pair { display: grid; grid-template-columns: 5fr 7fr; gap: 14px; margin-right: 36px; }
@media(max-height: 860px) {
  .photo-row { margin-bottom: 16px; }
  .photo-row .item-photo { width: 128px; height: 94px; }
  .price-line { padding: 12px; }
  .fields-title { padding-block: 8px; }
  .sku-list { max-height: max(333px, calc(100dvh - 430px - var(--review-height, 0px))); }
}
@media(max-width: 1410px) {
  .sku-list { padding-right: 10px; }
  .sku-list button { padding: 10px 8px; gap: 8px; }
  .sku-list img { width: 44px; height: 44px; }
  .sku-label { font: var(--td-font-body-small); }
}
@media(max-width: 1300px) {
  .split { gap: 18px; }
  .photo-row { gap: 12px; flex-wrap: wrap; }
  .item-photo { width: 144px; height: 120px; }
}
</style>
