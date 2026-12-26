<script setup lang="ts">
import { LocationIcon } from 'tdesign-icons-vue-next'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import DetailCopy from './DetailCopy.vue'
import { addresses } from './detail'
defineProps<{ position: {warehouse:string} }>()
</script>

<template>
  <t-popup trigger="click" placement="bottom-left" :show-arrow="true">
    <t-button size="small" variant="text" :theme="buttonTheme('view')" :aria-label="'查看'+position.warehouse+'地址'">
      <template #icon><LocationIcon/></template>地址
    </t-button>
    <template #content>
      <t-space direction="vertical" size="small" class="address-content" data-address>
        <strong>{{position.warehouse}}</strong>
        <div>{{addresses[position.warehouse] || '暂未登记地址'}}</div>
        <DetailCopy v-if="addresses[position.warehouse]" label="复制仓库地址" text="复制地址" :value="addresses[position.warehouse]" />
      </t-space>
    </template>
  </t-popup>
</template>

<style scoped>
.address-content { max-width: min(320px, 75vw); padding: var(--td-comp-paddingTB-s) var(--td-comp-paddingLR-s); }
.address-content strong { font: var(--td-font-mark-medium); }
</style>
