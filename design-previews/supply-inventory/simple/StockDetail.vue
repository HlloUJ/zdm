<script setup lang="ts">
import { provide } from 'vue'
import { ArrowLeftIcon } from 'tdesign-icons-vue-next'
import { Drawer as TDrawer } from 'tdesign-vue-next'
import DetailBody from './DetailBody.vue'
import DesignSwitcher from './DesignSwitcher.vue'
import { createWorkspace,workspaceKey } from './detailState'
import type {Sku} from './model'

const props=defineProps<{product:Sku;design:number;section?:string;back:string;narrow:boolean}>()
const emit=defineEmits<{ close:[]; change:[value:number,section:string] }>()
const workspace=createWorkspace(props,(mode,section)=>emit('change',mode,section))
provide(workspaceKey,workspace)
</script>

<template>
  <t-drawer v-if="design===5" :visible="true" :footer="false" :close-btn="true" size="min(1056px, 100%)"
    placement="right" @close="emit('close')">
    <template #header>
      <t-space align="center"><span>库存详情</span><DesignSwitcher :design="design" @change="workspace.switchDesign"/></t-space>
    </template>
    <DetailBody :design="design"/>
  </t-drawer>
  <div v-else class="stock-detail-page">
    <header class="detail-page-tools">
      <div class="detail-page-nav">
        <t-link theme="default" :href="back" @click.prevent="emit('close')">
          <template #prefix-icon><ArrowLeftIcon/></template>返回列表
        </t-link>
        <t-divider layout="vertical"/>
        <h1>库存详情</h1>
      </div>
      <DesignSwitcher :design="design" @change="workspace.switchDesign"/>
    </header>
    <DetailBody :narrow="narrow" :design="design"/>
  </div>
</template>
