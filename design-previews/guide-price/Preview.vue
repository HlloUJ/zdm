<template>
  <div class="admin-layout">
    <AdminTopNav inert />
    <div class="admin-shell">
      <AdminSideMenu inert />
      <main class="page">
        <GuideForm :key="version" :version="version" />
        <nav v-if="!capture" aria-label="方案切换">
          <span>设计预览 · 模拟数据</span>
          <t-radio-group v-model="version" variant="default-filled">
            <t-radio-button v-for="(label,i) in labels" :key="label" :value="i+1">
              0{{ i+1 }} {{ label }}
            </t-radio-button>
          </t-radio-group>
        </nav>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import AdminTopNav from './AdminTopNav.vue';
import AdminSideMenu from './AdminSideMenu.vue';
import GuideForm from './GuideForm.vue';
const labels = ['逐行对照','三栏并排','左选右改','页签试算','行内展开'];
const capture = location.search === '?capture';
const version = ref(Number(location.hash.slice(1)) || 1);
</script>

<style scoped>
nav {
  margin: 40px auto 0;
  display:flex;
  justify-content:center;
  flex-wrap:wrap;
  gap:16px;
  align-items:center;
  color:var(--td-text-color-secondary);
  font:var(--td-font-body-medium);
}
</style>
