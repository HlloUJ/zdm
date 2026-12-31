<script setup lang="ts">
import {computed,h,ref,shallowRef,nextTick,onBeforeUnmount} from 'vue'
import {AdminListPage} from '@/components/foundation'
import AdminTopNav from './AdminTopNav.vue'
import AdminSideMenu from './AdminSideMenu.vue'
import Product from './Product.vue'
import Breakdown from './Breakdown.vue'
import ActionForm from './ActionForm.vue'
import History from './History.vue'
import {examples, count, platform, type Sku, type Action, type Change} from './model'

const products=ref(examples())
const keyword=ref('')
const expanded=ref<(string|number)[]>([products.value[0].id])
const modal=shallowRef<{p:Sku; action:Action}|null>(null)
const history=shallowRef<Sku|null>(null)
const latest=shallowRef<{id:string;change:Change}|null>(null)
const resetting=ref(false)
const rows=computed(()=>{
  const q=keyword.value.trim().toLowerCase()
  return products.value.filter(p=>[p.name,p.spec,p.id,p.kind].join(' ').toLowerCase().includes(q))
})
function search(value:string) {
  keyword.value=value || ''
  expanded.value=rows.value.length?[rows.value[0].id]:[]
}
const width=ref(window.innerWidth)
const resize=()=>{width.value=window.innerWidth}
window.addEventListener('resize',resize)
onBeforeUnmount(()=>window.removeEventListener('resize',resize))
const compact=computed(()=>width.value<1340)
const small=computed(()=>width.value<1160)
const columns=computed(()=>[
  {colKey:'product',title:compact.value?'商品与规格':'商品信息',width:small.value?196:236},
  ...(compact.value?[]:[{colKey:'spec',title:'销售规格',width:185}]),
  ...(small.value?[{colKey:'owners',title:'库存分布',width:128}]:[
    {colKey:'mine',title:'装点猫自有',minWidth:106,align:'right' as const},
    {colKey:'theirs',title:'供应商库存',minWidth:106,align:'right' as const},
  ]),
  {colKey:'total',title:small.value?'合计':'库存合计',minWidth:small.value?75:95,align:'right' as const},
  {colKey:'operation',title:'操作',width:small.value?168:203,align:'center' as const},
])
const table=computed(()=>({
  data:rows.value,columns:columns.value,rowKey:'id',tableLayout:'fixed' as const,hover:true,
  expandedRowKeys:expanded.value,
  onExpandChange:(keys:(string|number)[])=>{expanded.value=keys},
  expandedRow:(_h:unknown,{row:p}:{row:Sku})=>h(Breakdown,{p,
    latest:latest.value?.id===p.id?latest.value.change:undefined,
    dismiss:()=>{latest.value=null},showHistory:()=>{history.value=p},
  }),
}))
async function finished(p:Sku,change:Change){
  modal.value=null
  expanded.value=[...new Set([...expanded.value,p.id])]
  latest.value={id:p.id,change}
  await nextTick()
  const element=document.querySelector<HTMLElement>('[data-stock="'+p.id+'"]')
  if(element && element.getBoundingClientRect().bottom>window.innerHeight-8)
    element.scrollIntoView({block:'center'})
}
function reset(){
  products.value=examples()
  latest.value=null
  search('')
  resetting.value=false
  window.scrollTo({top:0})
}
</script>
<template>
  <div class="admin-layout">
    <AdminTopNav inert/>
    <div class="admin-shell">
      <AdminSideMenu inert/>
      <main class="page zdm-admin-responsive-page stock-page">
        <AdminListPage :table-props="table">
          <template #topContent>
            <div class="stock-tools">
              <div class="stock-search">
                <h1>商品库存</h1>
                <t-input :value="keyword" placeholder="请输入商品名称、规格、编号或类型" aria-label="搜索商品" clearable @change="search">
                  <template #prefix-icon><t-icon name="search"/></template>
                </t-input>
              </div>
              <div class="sample-tools">
                <span>模拟数据</span>
                <t-link href="#" @click.prevent="resetting=true" theme="default">
                  <template #prefix-icon><t-icon name="refresh"/></template>重置体验
                </t-link>
              </div>
            </div>
          </template>
          <template #expandIcon="{row}">
            <t-button theme="default" shape="square" size="small" variant="text" :aria-expanded="expanded.includes(row.id)"
              :aria-label="(expanded.includes(row.id)?'收起':'展开')+row.name+row.spec+'库存明细'"><t-icon name="chevron-right"/></t-button>
          </template>
          <template #product="{row}"><Product :p="row" :compact="compact"/></template>
          <template #owners="{row}">
            <div class="owner-count" :data-self="row.id"><span>装点猫</span>{{count(row,b=>b.owner===platform)}} {{row.unit}}</div>
            <div class="owner-count" :data-vendor="row.id"><span>供应商</span>{{count(row,b=>b.owner!==platform)}} {{row.unit}}</div>
          </template>
          <template #mine="{row}"><span :data-self="row.id">{{count(row,b=>b.owner===platform)}} {{row.unit}}</span></template>
          <template #theirs="{row}"><span :data-vendor="row.id">{{count(row,b=>b.owner!==platform)}} {{row.unit}}</span></template>
          <template #total="{row}"><strong class="stock-total" :data-total="row.id">{{count(row)}} {{row.unit}}</strong></template>
          <template #operation="{row}">
            <div class="sku-actions" :data-actions="row.id">
              <t-link theme="primary" href="#" @click.prevent="modal={p:row,action:'入库'}">入库</t-link>
              <t-link theme="primary" href="#" :disabled="!count(row)" @click.prevent="modal={p:row,action:'出库'}">出库</t-link>
              <t-link theme="primary" href="#" :disabled="!count(row)" @click.prevent="modal={p:row,action:'变更货主'}">变更货主</t-link>
            </div>
          </template>
          <template #empty>
            <t-empty description="没有找到对应商品"><template #action><t-link theme="primary" href="#" @click.prevent="search('')">查看全部商品</t-link></template></t-empty>
          </template>
        </AdminListPage>
      </main>
    </div>
  </div>
  <ActionForm v-if="modal" v-bind="modal" @close="modal=null" @done="finished"/>
  <History v-if="history" :p="history" @close="history=null"/>
  <t-dialog v-model:visible="resetting" placement="center" header="重置体验" confirm-btn="确认重置" @confirm="reset">
    将恢复示例库存，并清空本次体验的变动记录。
  </t-dialog>
</template>
