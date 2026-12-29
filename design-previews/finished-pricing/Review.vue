<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import AdminTopNav from './AdminTopNav.vue';
import AdminSideMenu from './AdminSideMenu.vue';
import Pricing from './Pricing.vue';

const labels = ['整表比价', '看图选款', '逐项核价', '分级比价', '优先补价'];
const readVersion = () => Number(/^#0?([1-5])$/.exec(location.hash)?.[1] || 1);
const version = ref(readVersion());
const clean = location.search === '?page';
function sync() {
  version.value = readVersion();
  window.scrollTo(0, 0);
}
function choose(value: number) { location.hash = String(value); }
onMounted(() => window.addEventListener('hashchange', sync));
onUnmounted(() => window.removeEventListener('hashchange', sync));
</script>

<template>
  <nav v-if="!clean" class="review-nav" aria-label="预览方案">
    <span>设计预览 · 模拟数据</span>
    <t-radio-group :value="version" variant="default-filled" @change="choose">
      <t-radio-button v-for="(item, i) in labels" :key="item" :value="i+1">0{{ i+1 }} {{ item }}</t-radio-button>
    </t-radio-group>
    <t-link theme="primary" :href="'?page#' + version" target="_blank">单独查看</t-link>
  </nav>
  <div class="admin-layout" :class="{ 'review-frame': !clean }">
    <AdminTopNav inert />
    <div class="admin-shell">
      <AdminSideMenu inert />
      <main class="page zdm-admin-responsive-page">
        <Pricing :key="version" :version="version" />
      </main>
    </div>
  </div>
</template>

<style scoped>
.review-nav {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 24px;
  padding: 12px;
  background: var(--td-bg-color-container);
  border-bottom: 1px solid var(--td-component-border);
  flex-wrap: wrap;
}
.review-frame { --review-height: 57px; }
</style>
