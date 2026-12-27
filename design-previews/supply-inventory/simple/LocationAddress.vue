<script setup lang="ts">
import { LocationIcon } from 'tdesign-icons-vue-next'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import DetailCopy from './DetailCopy.vue'
import type { Position } from './detail'
defineProps<{ position: Position }>()
</script>

<template>
  <t-popup trigger="click" placement="bottom-left" :show-arrow="true">
    <t-button size="small" variant="text" :theme="buttonTheme('view')" :aria-label="'查看'+position.warehouse+'地址'">
      <template #icon><LocationIcon/></template>地址
    </t-button>
    <template #content>
      <t-space direction="vertical" size="small" class="address-content" data-address>
        <strong>{{position.warehouse}}</strong>
        <div>{{position.address || '暂未登记地址'}}</div>
        <DetailCopy v-if="position.address" label="复制存放地址" text="复制地址" :value="position.address" />
      </t-space>
    </template>
  </t-popup>
</template>

<style scoped>
.address-content { max-width: min(320px, 75vw); padding: var(--td-comp-paddingTB-s) var(--td-comp-paddingLR-s); }
.address-content strong { font: var(--td-font-mark-medium); }
</style>
