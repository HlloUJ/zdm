<script setup lang="ts">
import { computed } from 'vue'
import { Text as TText, type PrimaryTableCol } from 'tdesign-vue-next'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import type { Position } from './detail'
import LocationAddress from './LocationAddress.vue'

const props=defineProps<{ rows: Position[]; filter?: boolean; selected?: string; single?: boolean; compact?: boolean }>()
const emit=defineEmits<{ choose:[key:string] }>()
const columns = computed<PrimaryTableCol[]>(() => [
  ...(props.single ? [] : [{colKey:'warehouse',title:'存放仓库',width:props.compact?198:224}]),
  {colKey:'owner',title:'货主',width:props.compact?96:140},
  {colKey:'total',title:'总库存',width:props.compact?65:102},
  {colKey:'locked',title:'锁定库存',width:props.compact?78:108},
  {colKey:'available',title:'可售库存',width:props.compact?78:108},
  ...(props.filter ? [{colKey:'action',title:'操作',width:props.compact?90:126}] : []),
])
function span({rowIndex,col}:{rowIndex:number;col:{colKey?:string}}) {
  if(col.colKey!=='warehouse') return {}
  const row=props.rows[rowIndex]
  if (props.rows[rowIndex-1]?.warehouse===row.warehouse) return {}
  return {rowspan:props.rows.filter(b=>b.warehouse===row.warehouse).length}
}
</script>

<template>
  <t-table data-distribution row-key="key" :columns="columns" :data="rows" :size="compact?'small':'medium'"
    :rowspan-and-colspan="span">
    <template #warehouse="{row}">
      <div class="detail-site-name"><span>{{row.warehouse}}</span><LocationAddress :position="row"/></div>
    </template>
    <template #owner="{row}"><span :data-position="row.key">{{row.owner}}</span></template>
    <template #total="{row}"><span data-position-total>{{row.total}}</span></template>
    <template #locked="{row}"><span data-position-locked>{{row.locked}}</span></template>
    <template #available="{row}"><TText data-position-sale :theme="row.available===0?'warning':undefined">{{row.available}}</TText></template>
    <template #action="{row}">
      <t-link :theme="buttonTheme('view')" :data-filter="row.key" :disabled="!row.locked" href="#"
        @click.prevent="emit('choose',selected===row.key?'':row.key)">{{selected===row.key?'查看全部':'查看订单'}}</t-link>
    </template>
  </t-table>
</template>
