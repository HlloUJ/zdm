<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import Sheet from './Sheet.vue';
import './sheet-looks.css';

const looks = [
  ['06', '原版'], ['07', '轻线留白'], ['08', '金额优先'],
  ['09', '同款分组'], ['10', '紧凑表格'], ['11', '缺价定位'],
];
const clean = new URLSearchParams(location.search).has('page');
const fromUrl = () => looks.find(([id]) => id === location.hash.slice(1))?.[0] ?? '07';
const current = ref(fromUrl());
function sync() { current.value = fromUrl(); }
function switchLook(id: string) { location.hash = id; }
onMounted(() => window.addEventListener('hashchange', sync));
onUnmounted(() => window.removeEventListener('hashchange', sync));
</script>

<template>
  <Sheet :look="current === '06' ? undefined : current" />
  <!-- The review controls occupy the empty middle of the demo header only. -->
  <nav v-if="!clean" class="look-review" aria-label="定价表样式对比">
    <t-radio-group :value="current" variant="default-filled" @change="switchLook">
      <t-radio-button v-for="[id, title] in looks" :key="id" :value="id" :title="title">
        {{ id }}<span class="look-title"> {{ title }}</span>
      </t-radio-button>
    </t-radio-group>
    <t-link theme="primary" size="small" hover="color" :href="'?page#' + current" target="_blank">单独查看</t-link>
  </nav>
</template>

<style scoped>
.look-review {
  position: fixed;
  z-index: 100;
  top: 0;
  inset-inline: 356px;
  height: 64px;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: var(--td-size-6);
  white-space: nowrap;
}
.look-title { margin-inline-start: var(--td-size-2); }
@media (max-width: 1399px) {
  .look-review .look-title { display: none; }
}
@media (max-width: 1060px) {
  .look-review { inset-inline: 0; top: auto; bottom: var(--td-size-1); height: 26px; }
}
</style>
