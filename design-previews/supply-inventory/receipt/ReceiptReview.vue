<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { AdminListPage, adminFeedback } from '@/components/foundation'
import { Text as TText, type PrimaryTableCol } from 'tdesign-vue-next'
import AdminTopNav from '../simple/AdminTopNav.vue'
import AdminSideMenu from '../simple/AdminSideMenu.vue'
import ProductIdCopy from '@/components/ProductIdCopy.vue'
import Product from '../simple/Product.vue'
import { pageFor } from '../simple/inventoryPages'
import { listExamples } from '../simple/listData'
import { count, locked, type Sku } from '../simple/stock'
import ReceiptDialog from './ReceiptDialog.vue'
import { example, scenarios } from './scenarios'
import { lookup, type Receipt } from './locations'

const samples=listExamples()
const menu=ref(pageFor(window.location.hash.split('/')[0]))
const products=computed(()=>samples.filter(p=>p.kind===menu.value.kind).slice(0,5))
const history=ref<(Receipt & {id:string})[]>([])
const total=(p:Sku)=>count(p)+history.value.reduce((n,entry)=>entry.id===p.id?n+entry.quantity:n,0)
const latest=computed(()=>history.value.find(entry=>products.value.some(p=>p.id===entry.id)))
const lastUnit=computed(()=>lookup(latest.value?.organisation??''))
const lastProduct=computed(()=>products.value.find(p=>p.id===latest.value?.id))
const selected=ref<Sku>()
const scenario=ref('')
let sequence=0
function open(product:Sku,key='') {
  selected.value=product
  scenario.value=key
  sequence++
}
function enter(){
  const [kind,preset]=window.location.hash.split('/')
  menu.value=pageFor(kind)
  open(products.value[0],preset)
}
enter()
window.addEventListener('hashchange',enter)
onBeforeUnmount(()=>window.removeEventListener('hashchange',enter))
function save(item:Receipt){
  if(!selected.value) return
  const p=selected.value
  history.value.unshift({...item,id:p.id})
  selected.value=undefined
  adminFeedback.success(p.name+'已入库 '+item.quantity+' '+p.unit+'，总库存 '+total(p))
}
const columns:PrimaryTableCol[]=[
  {colKey:'product',title:'商品信息',width:238},
  {colKey:'spec',title:'销售规格',width:196},
  {colKey:'total',title:'总库存',width:94},
  {colKey:'locked',title:'锁定库存',width:112},
  {colKey:'available',title:'可售库存',width:112},
  {colKey:'actions',title:'操作',width:92},
]
</script>
<template>
  <div class="admin-layout">
    <AdminTopNav inert/>
    <div class="admin-shell">
      <AdminSideMenu :active-menu="menu.path"/>
      <main class="page zdm-admin-responsive-page stock-page receipt-review">
        <header>
          <h1>{{menu.label}}</h1>
          <t-space align="center"><span>入库弹框独立预览 · 模拟数据</span>
            <t-link href="#" @click.prevent="history=[]"><template #prefix-icon><t-icon name="refresh"/></template>重置体验</t-link>
          </t-space>
        </header>
        <div class="scenarios">
          <span>入库示例</span>
          <t-space break-line>
            <t-link v-for="s in scenarios" :key="s.id" :data-scenario="s.id" theme="primary" href="#"
              @click.prevent="open(products[0],s.id)">{{s.label}}</t-link>
          </t-space>
        </div>
        <AdminListPage :key="menu.path" :filters="[]" :table-props="{rowKey:'specId',data:products,columns,hover:true}">
          <template #product="{row}"><Product :p="row"/></template>
          <template #spec="{row}">
            {{row.spec}}
            <div class="sku-code">规格ID：{{row.specId}}<ProductIdCopy kind="规格" :value="row.specId"/></div>
          </template>
          <template #total="{row}"><span :data-total="row.id">{{total(row)}}</span></template>
          <template #locked="{row}">{{locked(row)}}</template>
          <template #available="{row}"><TText :theme="total(row)===locked(row)?'warning':undefined">{{total(row)-locked(row)}}</TText></template>
          <template #actions="{row}"><t-link theme="primary" :data-open="row.id" href="#" @click.prevent="open(row)">入库</t-link></template>
        </AdminListPage>
        <div class="last-receipt" v-if="latest&&lastProduct" data-last>
          <t-space align="center" break-line>
            <strong>最近一次入库</strong>
            <span>{{lastProduct.name}} · {{lastProduct.spec}}</span>
            <span>+{{latest.quantity}} {{lastProduct.unit}}</span>
            <span>{{latest.purchase}}</span><span v-if="latest.provider">供货方 · {{lookup(latest.provider)?.label}}</span>
          </t-space>
          <div>{{[lastUnit?.kind??latest.place,lastUnit?.name,latest.site].filter(Boolean).join(' / ')}}　{{latest.address}}</div>
          <div v-if="latest.note" class="last-note">备注 · {{latest.note}}</div>
        </div>
      </main>
    </div>
  </div>
  <ReceiptDialog v-if="selected" :key="sequence" :product="selected" :total="total(selected)"
    :initial="example(scenario,menu.kind==='配件')" @close="selected=undefined" @save="save"/>
</template>
<style scoped>
.receipt-review header, .scenarios {
  display:flex; align-items:center; gap:var(--td-comp-margin-xl);
  color:var(--td-text-color-secondary); font:var(--td-font-body-medium);
}
.receipt-review header { justify-content:space-between; margin-bottom:var(--td-comp-margin-l); }
.receipt-review h1 { font:var(--td-font-title-large); color:var(--td-text-color-primary); }
.scenarios, .last-receipt {
  padding:var(--td-comp-paddingTB-l) var(--td-comp-paddingLR-xxl);
  background:var(--td-bg-color-container); border-radius:var(--td-radius-medium);
}
.scenarios { margin-bottom:var(--td-comp-margin-l); }
.scenarios > span { flex:none; }
.last-receipt { display:grid; gap:var(--td-comp-margin-s); margin-top:var(--td-comp-margin-l); font:var(--td-font-body-medium); }
.last-note { white-space:pre-wrap; overflow-wrap:anywhere; }
.last-receipt strong { font:var(--td-font-mark-medium); }
</style>
