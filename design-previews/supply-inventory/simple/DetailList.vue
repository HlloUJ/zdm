<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { PrimaryTableCol } from 'tdesign-vue-next'
import { AdminListPage, type ListFilter } from '@/components/foundation'
import { useWorkspace } from './detailState'

const props=defineProps<{
  data: Record<string,unknown>[]; columns:PrimaryTableCol[]; rowKey:string; filters:ListFilter[]
  compact?:boolean; empty:string; span?: (args:{rowIndex:number;col:{colKey?:string}})=>{rowspan?:number}
}>()
const { panel, apply, reset, scope, sharedSite, linked, changeSite, panelWidth } = useWorkspace()
const filtered=computed(()=>Object.values(scope.value).some(Boolean))
// At narrow widths, use Table's bottomContent slot for the native small pager.
const smallPager=computed(()=>panelWidth.value<=736)
const pager=computed(()=>({
  current:panel.value.current,pageSize:panel.value.pageSize,pageSizeOptions:[5,10,20],total:props.data.length,
}))
const table=computed(()=>{
  const {current,pageSize}=pager.value
  return {
    // Both pager placements share one slice, including when the panel changes width.
    data:props.data.slice((current-1)*pageSize,current*pageSize), disableDataPage:true,
    columns:props.columns, rowKey:props.rowKey, hover:true,
    size:props.compact?'small' as const:'medium' as const,
    rowspanAndColspan:props.span,
    pagination:props.data.length && !smallPager.value ? pager.value : undefined,
  }
})
const top=ref<HTMLElement>()
function resetAll() {
  if (linked.value && sharedSite.value) changeSite('')
  reset()
}
function changePage({current,pageSize}:{current:number;pageSize:number}) {
  const view=panel.value
  view.current=view.pageSize===pageSize ? current : 1
  view.pageSize=pageSize
  nextTick(()=>top.value?.scrollIntoView({block:'start'}))
}
</script>

<template>
  <div ref="top" class="detail-list">
    <AdminListPage v-model:filter-values="panel.draft" :filters="filters" :table-props="table"
      @search="apply()" @reset="reset" @page-change="changePage">
      <template v-for="(_,name) in $slots" #[name]="slot"><slot :name="name" v-bind="slot ?? {}"/></template>
      <template v-if="smallPager && data.length" #bottomContent>
        <div class="detail-pagination">
          <t-pagination v-bind="pager" size="small" @change="changePage"/>
        </div>
      </template>
      <template #empty>
        <t-empty :description="filtered?'没有符合条件的记录':empty">
          <template v-if="filtered" #action><t-link theme="primary" href="#" @click.prevent="resetAll">清空查询条件</t-link></template>
        </t-empty>
      </template>
    </AdminListPage>
  </div>
</template>
