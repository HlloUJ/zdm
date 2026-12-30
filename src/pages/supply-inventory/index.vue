<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, provide, reactive, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Text as TText, type PrimaryTableCol } from 'tdesign-vue-next'
import { SearchIcon } from 'tdesign-icons-vue-next'
import { useDelayedLoading } from '@/composables/useDelayedLoading'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import { AdminListLayout, AdminListToolbar, adminFeedback } from '@/components/foundation'
import { getSafeErrorMessage } from '@/components/foundation/feedback/adminFeedback'
import AdminTopNav from '@/components/AdminTopNav.vue'
import AdminSideMenu from '@/components/AdminSideMenu.vue'
import ProductIdCopy from '@/components/ProductIdCopy.vue'
import { getLoginUser } from '@/services/auth'
import { hasPermission } from '@/services/adminPermissions'
import { inventoryLinks, type InventoryKind } from '@/services/supplyInventoryPages'
import { listInventory, inventoryDetail, changeInventory, type Action, type InventoryLine } from '@/services/supplyInventory'
import './inventory.css'
import Product from './Product.vue'
import PurchaseDialog from './PurchaseDialog.vue'
import StockOperation from './StockOperation.vue'
import LocationReceipt from './LocationReceipt.vue'
import ReceiptDialog from './ReceiptDialog.vue'
import IssueDialog from './issue/IssueDialog.vue'
import AllocationDialog from './allocation/AllocationDialog.vue'
import { canIssue } from './issue/issue'
import { receiptLine, type Inbound } from './receive'
import StockDetail from './StockDetail.vue'
import type { Section } from './detailState'
import type { Position } from './detail'
import { available, breakdown, count, locked, toSku, inventoryKey, type Sku, type Operation } from './stock'

const props=defineProps<{kind:InventoryKind;permissionPrefix:string}>()
const router=useRouter()
const route=useRoute()
const page=computed(()=>inventoryLinks.find(item=>item.kind===props.kind)!)
const can=(permission:string)=>hasPermission(getLoginUser(),props.permissionPrefix+'.'+permission)
const spec=computed(()=>typeof route.query.sku==='string' && /^\d+$/.test(route.query.sku) && can('detail') ? route.query.sku : '')
const section=computed(()=>String(route.query.tab||'locations'))
const newView=()=>({ keyword:'', current:1, pageSize:10, offset:0 })
const views=reactive({finished:newView(),accessory:newView()})
const view=computed(()=>views[props.kind])
const rows=shallowRef<Sku[]>([])
const total=ref(0)
const loading=ref(false)
const tableLoading=useDelayedLoading(()=>loading.value)
const saving=ref(false)
const detailProduct=shallowRef<Sku>()
type ListAction = '列表入库' | '列表出库' | '列表调拨'
type Modal = {p:Sku;action:ListAction} | {p:Sku;action:Operation;position:Position}
const modal=shallowRef<Modal|null>(null)
const href=(p:Sku)=>router.resolve({path:page.value.path,query:{sku:p.specId,tab:'locations'}}).href

function detail(p:Sku) {
  view.value.offset=window.scrollY
  void router.push({path:page.value.path,query:{sku:p.specId,tab:'locations'},state:{fromInventory:true}})
}
function changeSection(tab:Section) {
  void router.replace({path:page.value.path,query:{sku:spec.value,tab},state:{fromInventory:!!history.state?.fromInventory}})
}
function closeDetail() {
  if (history.state?.fromInventory) router.back()
  else void router.replace(page.value.path)
}
let reader:AbortController|undefined
async function load(row?:Sku, action:ListAction='列表入库') {
  reader?.abort()
  const request=reader=new AbortController()
  const {signal}=request
  const state=view.value
  const kind=props.kind
  loading.value=true
  try {
    if (spec.value || row) {
      const data=await inventoryDetail(kind,row?.id??spec.value,!!row && action==='列表入库',signal)
      if (signal.aborted) return
      const p=toSku(data,data.products.records[0],kind)
      if (row) {
        if (action!=='列表入库' && !canIssue(p)) {
          adminFeedback.warning('库存已变化，暂无可售库存')
          await load()
          return
        }
        modal.value={p,action}
      }
      else detailProduct.value=p
    } else {
      const data=await listInventory(kind,state.keyword.trim(),state.current,state.pageSize,signal)
      if (signal.aborted) return
      rows.value=data.products.records.map(product=>toSku(data,product,kind))
      total.value=data.products.total
      state.current=data.products.page
      await nextTick()
      if (!signal.aborted && state.offset) {
        window.scrollTo({top:state.offset})
        state.offset=0
      }
    }
  } catch(error) {
    if (signal.aborted) return
    adminFeedback.error(getSafeErrorMessage(error,'库存加载失败，请刷新后重试'))
    if (spec.value && !detailProduct.value) void router.replace(page.value.path)
  } finally {
    if (!signal.aborted) loading.value=false
  }
}
watch([()=>props.kind,spec],()=>{
  modal.value=null
  detailProduct.value=undefined
  rows.value=[]
  total.value=0
  if (spec.value) window.scrollTo({top:0})
  void load()
},{immediate:true})
onBeforeUnmount(()=>reader?.abort())

function search(value:string|number) {
  const state=view.value
  state.keyword=String(value ?? '')
  state.current=1
  state.offset=0
  void load()
}
function changePage(info:{current:number;pageSize:number}) {
  const state=view.value
  state.current=info.pageSize===state.pageSize?info.current:1
  state.pageSize=info.pageSize
  void load()
}
const narrow = window.matchMedia('(max-width: 1271px)')
const compact = ref(narrow.matches)
function resize() { compact.value = narrow.matches }
narrow.addEventListener('change', resize)
onBeforeUnmount(() => narrow.removeEventListener('change', resize))

const columns = computed<PrimaryTableCol[]>(() => [
  { colKey: 'product', title: '商品信息', width: compact.value ? 156 : 244 },
  { colKey: 'spec', title: '销售规格', width: compact.value ? 120 : 184 },
  { colKey: 'total', title: '总库存', width: compact.value ? 62 : 74 },
  { colKey: 'locked', title: '锁定库存', width: compact.value ? 73 : 89 },
  { colKey: 'available', title: '可售库存', width: compact.value ? 73 : 89 },
  { colKey: 'operation', title: '操作', width: compact.value ? 184 : 196, fixed: 'right' },
])
const table = computed(() => ({
  data: rows.value, loading: tableLoading.value, disableDataPage: true, columns: columns.value, size: compact.value ? 'small' as const : 'medium' as const,
  rowKey: 'specId', hover: true,
  verticalAlign: 'top' as const,
  // Keep the native table header below the admin shell's sticky navigation.
  headerAffixedTop: { offsetTop: 64 },
  pagination: { current: view.value.current, pageSize: view.value.pageSize,
    pageSizeOptions: [10, 20, 50], total: total.value },
}))
function operateAt(p:Sku,action:Operation,position:Position) {
  if (action==='出库' && position.available<=0) return
  modal.value={p,action,position}
}
async function save(p:Sku,action:Action,lines:InventoryLine[]) {
  if (saving.value || !lines.length) return false
  saving.value=true
  const opened=modal.value
  try {
    const result=await changeInventory(p.kind,p.id,p.revision,action,lines)
    if (opened===modal.value) modal.value=null
    adminFeedback.success(p.name+action+'成功，总库存 '+result.total+'，可售库存 '+result.available)
    if (p.kind===props.kind && (!spec.value || spec.value===p.id)) await load()
    return true
  } catch(error) {
    adminFeedback.error(getSafeErrorMessage(error,action+'失败，请刷新后重试'))
    return false
  } finally {
    saving.value=false
  }
}
function receive(value:Inbound|Inbound[]) {
  const product=modal.value?.p
  if (!product) return
  const entries=Array.isArray(value)?value:[value]
  return save(product,'入库',entries.map(item=>receiptLine(product,item)))
}
function closeModal() {
  if(!saving.value) modal.value=null
}
provide(inventoryKey,{can,save,saving})
</script>

<template>
  <div class="admin-layout">
    <AdminTopNav />
    <div class="admin-shell">
      <AdminSideMenu />
      <main class="page zdm-admin-responsive-page stock-page">
        <template v-if="!spec">
          <AdminListLayout :key="page.path">
            <template #toolbar>
              <AdminListToolbar has-actions>
                <div class="stock-search">
                  <t-input :value="view.keyword" clearable aria-label="搜索商品名称、商品ID或规格ID"
                    data-query-search-scope="商品名称/商品ID/规格ID" placeholder="请输入商品名称/商品ID/规格ID" @change="search">
                    <template #prefixIcon><SearchIcon /></template>
                  </t-input>
                </div>
              </AdminListToolbar>
            </template>
            <template #table>
              <t-table v-bind="table" @page-change="changePage">
                <template #product="{row}"><Product :p="row" /></template>
                <template #spec="{row}">
                  <div class="spec-name">{{row.spec}}</div>
                  <div class="sku-code stock-id" :data-spec-id="row.specId">
                    规格ID：<span class="stock-id-value">{{row.specId}}<ProductIdCopy kind="规格" :value="row.specId" /></span>
                  </div>
                </template>
                <template #total="{row}">
                  <t-tooltip :content="breakdown(row,'total')">
                    <span class="stock-figure" :data-total="row.id">{{count(row)}}</span>
                  </t-tooltip>
                </template>
                <template #locked="{row}">
                  <t-tooltip :content="breakdown(row,'locked')">
                    <span class="stock-figure" :data-locked="row.id">{{locked(row)}}</span>
                  </t-tooltip>
                </template>
                <template #available="{row}">
                  <t-tooltip :content="breakdown(row,'available')">
                    <TText class="stock-figure" :theme="available(row) <= 0 ? 'warning' : undefined" :data-available="row.id">{{available(row)}}</TText>
                  </t-tooltip>
                </template>
                <template #operation="{row}">
                  <t-space :data-actions="row.id" :break-line="compact" class="list-actions">
                    <t-link :theme="buttonTheme('view')" hover="color" v-if="can('detail')" :href="href(row)" @click.prevent="detail(row)" :data-detail="row.specId">详情</t-link>
                    <t-link :theme="buttonTheme('edit')" hover="color" href="#" v-if="can('inbound')" @click.prevent="load(row)">入库</t-link>
                    <t-link v-if="can('detail') && can('outbound')" :theme="buttonTheme('edit')" hover="color" href="#"
                      :data-list-issue="row.specId" aria-haspopup="dialog" :disabled="!canIssue(row)" :aria-disabled="!canIssue(row)"
                      :title="canIssue(row) ? undefined : '暂无可出库库存'"
                      @click.prevent="canIssue(row) && load(row,'列表出库')">出库</t-link>
                    <t-link v-if="can('detail') && can('transfer')" :theme="buttonTheme('edit')" hover="color" href="#"
                      :data-list-transfer="row.specId" aria-haspopup="dialog" :disabled="!canIssue(row)" :aria-disabled="!canIssue(row)"
                      :title="canIssue(row) ? undefined : '暂无可调拨库存'"
                      @click.prevent="canIssue(row) && load(row,'列表调拨')">调拨</t-link>
                  </t-space>
                </template>
                <template #empty>
                  <t-empty description="没有找到对应商品">
                    <template #action><t-link theme="primary" href="#" @click.prevent="search('')">清空查询条件</t-link></template>
                  </t-empty>
                </template>
              </t-table>
            </template>
          </AdminListLayout>
        </template>
        <StockDetail v-if="detailProduct" :key="detailProduct.specId+'-'+detailProduct.revision"
          :section="section" :product="detailProduct" :back="page.path"
          @close="closeDetail" @change="changeSection" @operate="operateAt"/>
      </main>
    </div>
  </div>
  <ReceiptDialog v-if="modal?.action==='列表入库'" :product="modal.p" @save="receive" @close="closeModal"/>
  <IssueDialog v-else-if="modal?.action==='列表出库'" :product="modal.p" @close="closeModal"/>
  <AllocationDialog v-else-if="modal?.action==='列表调拨'" :product="modal.p" @close="closeModal"/>
  <LocationReceipt v-else-if="modal?.action==='入库'" :product="modal.p" :position="modal.position"
    @save="receive" @close="closeModal"/>
  <PurchaseDialog v-else-if="modal?.action==='购买变更'" :product="modal.p" :position="modal.position" @close="closeModal"/>
  <StockOperation v-else-if="modal && 'position' in modal" :action="modal.action" :p="modal.p" :position="modal.position" @close="closeModal"/>
</template>

<style scoped>
.stock-search { width:clamp(252px,20vw,348px); }
@media (max-width:1279px) {
  .stock-search { width:min(240px,64vw); }
}
.stock-page .list-actions { row-gap:var(--td-comp-margin-xs); white-space:nowrap; }
.stock-figure { cursor:help; }
.spec-name { word-break: keep-all; overflow-wrap: anywhere; text-wrap: balance; }
</style>
