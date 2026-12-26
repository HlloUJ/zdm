<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import Photo from './Photo.vue';
import PriceField from './PriceField.vue';
import { levels, money, styles, unfilled, type Spec } from './fixtures';

const props = defineProps<{ rows: Spec[] }>();
defineEmits<{ zoom: [item: Spec['style']] }>();
const choice = ref(0);
const compact = ref(window.innerWidth < 1496 || window.innerHeight <= 860);
function resize() { compact.value = window.innerWidth < 1496 || window.innerHeight <= 860; }
onMounted(() => window.addEventListener('resize', resize));
onUnmounted(() => window.removeEventListener('resize', resize));
const items = computed(() => props.rows.filter(r => r.style.id === choice.value));
const cols = computed(() => [
  { colKey: 'name', title: '定价项目', width: compact.value ? 94 : 114, fixed: 'left' },
  ...items.value.map(item => ({ colKey: 's'+item.id, title: item.size, minWidth: compact.value ? 149 : 180, align: 'center' })),
]);
const lines = computed(() => [
  { name: '数量', key: 'quantity' }, { name: '成本价', key: 'cost' },
  ...levels.map(level => ({ name: level.label, key: level.key, level })),
]);
</script>

<template>
  <section class="by-style">
    <div class="gallery">
      <Photo :item="styles[choice]" class="main-image" @zoom="$emit('zoom', $event)" />
      <div class="strip">
        <button v-for="s in styles" :key="s.id" :aria-pressed="choice === s.id" type="button" @click="choice=s.id">
          <img :src="s.image" :alt="s.name" />
          <span>{{ s.name }}</span>
        </button>
      </div>
    </div>
    <div class="cross-price">
      <div class="caption">
        <h3>{{ styles[choice].name }}桌架</h3>
        <span>4 个尺寸</span>
        <span class="units">尺寸单位 mm</span>
      </div>
      <t-table row-key="key" :columns="cols" :data="lines" bordered :size="compact ? 'small' : 'medium'" :table-content-width="compact ? 'max(100%, 698px)' : 'max(100%, 850px)'">
        <template #name="{ row }"><span class="line-title">{{ row.name }}</span></template>
        <template v-for="item in items" :key="item.id" #[`s${item.id}`]="{ row }">
          <span v-if="row.key === 'quantity'">{{ item.quantity }}</span>
          <span v-else-if="row.key === 'cost'" class="line-title">{{ money(item.cost) }}</span>
          <div v-else class="style-price">
            <PriceField :row="item" :level="row.level" stacked />
          </div>
        </template>
      </t-table>
      <div class="summary">
        <span>本款共 {{ items.reduce((n,r) => n+r.quantity,0) }} 件</span>
        <span v-if="items.some(unfilled)">还有 {{ items.filter(unfilled).length }} 个规格待定价</span>
        <span v-else>本款价格已填齐</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.by-style { display: grid; grid-template-columns: clamp(244px, 23%, 360px) minmax(0, 1fr); gap: 32px; }
.gallery { display: grid; align-content: start; gap: 16px; }
.main-image { width: 100%; aspect-ratio: 1; }
.strip { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 12px; }
.strip button { cursor: pointer; display: grid; gap: 6px; color: var(--td-text-color-secondary);
  font: var(--td-font-body-small); background: transparent; border: 0; padding: 0; }
.strip img { border-radius: var(--td-radius-medium); display: block; width: 100%; aspect-ratio: 1.3; object-fit: cover; }
.strip button[aria-pressed=true] img { outline: 2px solid var(--td-brand-color); outline-offset: 2px; }
.strip button[aria-pressed=true] { color: var(--td-brand-color); }
.caption, .summary { display: flex; align-items: center; gap: 16px; }
.caption { margin-bottom: 16px; }
.summary { margin-top: 16px; }
.caption h3 { font: var(--td-font-title-medium); color: var(--td-text-color-primary); }
.caption .units { margin-left: auto; }
.cross-price { min-width: 0; font-variant-numeric: tabular-nums; }
.line-title { font: var(--td-font-mark-medium); color: var(--td-text-color-primary); }
.style-price { display: grid; gap: 4px; }
@media(max-width: 1495px) {
  .by-style { grid-template-columns: minmax(182px, 22%) minmax(0, 1fr); gap: 20px; }
  .strip { gap: 8px; }
  .strip button { white-space: nowrap; }
}
@media(max-width: 1249px) {
  .by-style { grid-template-columns: 1fr; gap: 20px; }
  .gallery { display: flex; align-items: center; gap: 24px; }
  .main-image { width: 150px; height: 100px; }
  .strip { grid-template-columns: repeat(3, 100px); }
}
</style>
