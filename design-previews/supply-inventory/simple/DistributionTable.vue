<script setup lang="ts">
import { computed } from 'vue'
import { Text as TText, type PrimaryTableCol } from 'tdesign-vue-next'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import LocationAddress from './LocationAddress.vue'
import DetailList from './DetailList.vue'
import { useWorkspace } from './detailState'

const props=defineProps<{compact:boolean; narrow:boolean}>()
const { info, matches, filters, lookUp, panel } = useWorkspace()
const rows = computed(()=>info.value.positions.filter(matches))
const columns = computed<PrimaryTableCol[]>(() => [
  {colKey:'warehouse',title:'存放位置',width:props.narrow?119:212},
  {colKey:'stockType',title:'库存类型',width:props.narrow?114:192},
  {colKey:'total',title:'总库存',width:props.compact?68:110},
  {colKey:'locked',title:'锁定库存',width:props.compact?78:115},
  {colKey:'available',title:'可售库存',width:props.compact?78:115},
  {colKey:'action',title:'操作',width:props.narrow?94:184},
])
function span({rowIndex,col}:{rowIndex:number;col:{colKey?:string}}) {
  if(col.colKey!=='warehouse') return {}
  const {current,pageSize}=panel.value
  const page=rows.value.slice((current-1)*pageSize,current*pageSize)
  const row=page[rowIndex]
  if (!row || page[rowIndex-1]?.warehouse===row.warehouse) return {}
  return {rowspan:page.filter(b=>b.warehouse===row.warehouse).length}
}
</script>

<template>
  <DetailList :data="rows" :filters="filters" :columns="columns" row-key="key" :compact="compact"
    :span="span" empty="该规格暂无库存">
    <template #warehouse="{row}">
      <div class="detail-site-name"><span>{{row.warehouse}}</span><LocationAddress :position="row"/></div>
    </template>
    <template #stockType="{row}">
      <span :data-position="row.key">{{row.stockType}}</span>
      <div class="detail-secondary" v-if="row.provider">{{row.provider}}</div>
    </template>
    <template #total="{row}"><span data-position-total>{{row.total}}</span></template>
    <template #locked="{row}"><span data-position-locked>{{row.locked}}</span></template>
    <template #available="{row}"><TText data-position-sale :theme="row.available===0?'warning':undefined">{{row.available}}</TText></template>
    <template #action="{row}">
      <t-space :direction="narrow?'vertical':'horizontal'" :size="narrow?'small':'medium'">
        <t-link :theme="buttonTheme('view')" :data-filter="row.key" :disabled="!row.locked" href="#"
          @click.prevent="lookUp(row,'orders')">查看订单</t-link>
        <t-link :theme="buttonTheme('view')" :data-ledger="row.key" href="#"
          @click.prevent="lookUp(row,'history')">变动记录</t-link>
      </t-space>
    </template>
  </DetailList>
</template>
