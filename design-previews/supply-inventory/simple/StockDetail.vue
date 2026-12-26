<script setup lang="ts">
import { provide } from 'vue'
import { ArrowLeftIcon } from 'tdesign-icons-vue-next'
import DetailBody from './DetailBody.vue'
import { createWorkspace, workspaceKey, type Section } from './detailState'
import type { Sku } from './model'

const props=defineProps<{product:Sku;section?:string;back:string}>()
const emit=defineEmits<{close:[]; change:[section:Section]}>()
provide(workspaceKey, createWorkspace(props,section=>emit('change',section)))
</script>

<template>
  <div class="stock-detail-page">
    <header class="detail-page-tools">
      <div class="detail-page-nav">
        <t-link theme="default" :href="back" @click.prevent="emit('close')">
          <template #prefix-icon><ArrowLeftIcon/></template>返回列表
        </t-link>
        <t-divider layout="vertical"/>
        <h1>库存详情</h1>
      </div>
      <span class="detail-sample">模拟数据</span>
    </header>
    <DetailBody/>
  </div>
</template>
