<script setup lang="ts">
import { computed, nextTick, ref, watchPostEffect } from 'vue'
import type { PrimaryTableCol, TableProps } from 'tdesign-vue-next'
import { AdminListPage, type ListFilter } from '@/components/foundation'
import { useWorkspace } from './detailState'

type TableRow=Record<string,unknown>
const props=defineProps<{
  data: (TableRow | TableRow[])[]; total?:number; loading?:boolean; columns:PrimaryTableCol[]; rowKey:string; filters:ListFilter[]
  compact?:boolean; pinHeader?:boolean; empty:string; expandedRowKeys?:(number|string)[]
  span?:TableProps['rowspanAndColspan']
}>()
const { panel, apply, reset, scope, panelWidth } = useWorkspace()
const filtered=computed(()=>Object.values(scope.value).some(Boolean))
// At narrow widths, use Table's bottomContent slot for the native small pager.
const smallPager=computed(()=>panelWidth.value<=736)
const pager=computed(()=>({
  current:panel.value.current,pageSize:panel.value.pageSize,pageSizeOptions:panel.value.pageSizeOptions,total:props.total??props.data.length,
}))
const table=computed(()=>{
  const {current,pageSize}=pager.value
  return {
    // Paginate movements before splitting a transfer into its two location rows.
    loading:props.loading, data:(props.total==null?props.data.slice((current-1)*pageSize,current*pageSize):props.data).flat(), disableDataPage:true,
    columns:props.columns, rowKey:props.rowKey, hover:true,
    size:props.compact?'small' as const:'medium' as const,
    rowspanAndColspan:props.span,
    expandIcon:false, expandedRowKeys:props.expandedRowKeys,
    pagination:props.data.length && !smallPager.value ? pager.value : undefined,
  }
})
const top=ref<HTMLElement>()
// TDesign's horizontal scroller contains the original thead. Follow the sticky
// filter's bottom edge vertically so the same cells stay aligned on horizontal scroll.
watchPostEffect(cleanup=>{
  if (!props.pinHeader || !top.value) return
  const filters=top.value.querySelector('.zdm-official-list-page__grid-filters')
  const grid=top.value.querySelector<HTMLTableElement>('.t-table__content table')
  const head=grid?.tHead
  if (!filters || !grid || !head) return
  const sync=()=>{
    const box=grid.getBoundingClientRect()
    const shift=Math.min(filters.getBoundingClientRect().bottom-box.top,box.height-head.offsetHeight)
    head.style.transform=shift>0 ? 'translateY('+shift+'px)' : ''
  }
  const observer=new ResizeObserver(sync)
  observer.observe(filters)
  observer.observe(grid)
  window.addEventListener('scroll',sync,{passive:true})
  cleanup(()=>{
    observer.disconnect()
    window.removeEventListener('scroll',sync)
    head.style.transform=''
  })
})
function changePage({current,pageSize}:{current:number;pageSize:number}) {
  const view=panel.value
  view.current=view.pageSize===pageSize ? current : 1
  view.pageSize=pageSize
  nextTick(()=>top.value?.scrollIntoView({block:'start'}))
}
</script>

<template>
  <div ref="top" class="detail-list" :class="{'detail-list--pinned':pinHeader}">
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
          <template v-if="filtered" #action><t-link theme="primary" href="#" @click.prevent="reset">清空查询条件</t-link></template>
        </t-empty>
      </template>
    </AdminListPage>
  </div>
</template>
