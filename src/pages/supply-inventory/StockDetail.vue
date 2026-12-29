<script setup lang="ts">
import { directoryKey } from './locations'
import { provide } from 'vue'
import { ArrowLeftIcon } from 'tdesign-icons-vue-next'
import DetailBody from './DetailBody.vue'
import type { Position } from './detail'
import { createWorkspace, workspaceKey, type Section } from './detailState'
import type { Operation, Sku } from './stock'

const props=defineProps<{product:Sku;section?:string;back:string}>()
const emit=defineEmits<{close:[]; change:[section:Section]; operate:[p:Sku, action:Operation, position:Position]}>()
provide(directoryKey,props.product.directory)
provide(workspaceKey, createWorkspace(props,
  section=>emit('change',section),
  (action,position)=>emit('operate',props.product,action,position),
))
</script>

<template>
  <section class="stock-detail-page" aria-label="库存详情">
    <DetailBody>
      <template #back>
        <t-tooltip content="返回列表" placement="bottom">
          <t-button variant="text" theme="default" shape="square" :href="back" aria-label="返回列表"
            data-back-to-list @click.prevent="emit('close')">
            <template #icon><ArrowLeftIcon/></template>
          </t-button>
        </t-tooltip>
      </template>
    </DetailBody>
  </section>
</template>
