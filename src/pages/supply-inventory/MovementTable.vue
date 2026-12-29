<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { DateRangePicker as TDateRangePicker, Tag as TTag, type PrimaryTableCol, type TableProps, type TagProps } from 'tdesign-vue-next'
import { ArrowRightIcon } from 'tdesign-icons-vue-next'
import DetailList from './DetailList.vue'
import { useWorkspace, selectField } from './detailState'
import { inventoryHistory, type Movement } from '@/services/supplyInventory'
import { adminFeedback, getSafeErrorMessage } from '@/components/foundation/feedback/adminFeedback'
import { external, own } from './stock'
import PurchaseStatus from './PurchaseStatus.vue'

const props=defineProps<{compact:boolean;narrow:boolean}>()
const {info,panel,scope}=useWorkspace()
const typeTags={
  入库:{theme:'success'},出库:{theme:'danger'},调拨:{theme:'primary'},盘点:{color:'#006b82'},购买变更:{color:'#7232d1'},
} satisfies Record<Movement['action'],Pick<TagProps,'theme'|'color'>>
const fields=[
  {key:'period',label:'变动时间'},
  selectField('type','变动类型',Object.keys(typeTags)),
]
const range=computed(()=>String(panel.value.draft.period || '').split('|').filter(Boolean))
const recent=(days:number):[Date,Date]=>{
  const start=new Date()
  start.setDate(start.getDate()-days+1)
  return [start,new Date()]
}
const dateFormat=computed(()=>props.narrow ? 'MM/DD' : props.compact ? 'YY/MM/DD' : 'YYYY-MM-DD')
const presets={'今天':recent(1),'近7天':recent(7),'近30天':recent(30)}
const signed = (value:number)=>value>0?'+'+value:String(value)
const changes=ref<Movement[]>([])
const total=ref(0)
const loading=ref(false)
watch(()=>[panel.value.applied,panel.value.current,panel.value.pageSize,info.value.product.id],async (_,__,cleanup)=>{
  const {kind,id}=info.value.product
  const [start,end]=String(scope.value.period||'').split('|')
  const params=new URLSearchParams({page:String(panel.value.current),pageSize:String(panel.value.pageSize)})
  if (start) params.set('start',start)
  if (end) params.set('end',end)
  if (scope.value.type) params.set('action',String(scope.value.type))
  const controller=new AbortController()
  cleanup(()=>controller.abort())
  loading.value=true
  try {
    const data=await inventoryHistory(kind,id,params,controller.signal)
    if (controller.signal.aborted) return
    changes.value=data.records
    total.value=data.total
    panel.value.current=data.page
  } catch(error) {
    if (!controller.signal.aborted) adminFeedback.error(getSafeErrorMessage(error,'库存变动记录加载失败'))
  } finally {
    if (!controller.signal.aborted) loading.value=false
  }
},{immediate:true})
const dates=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
const rows=computed(()=>changes.value.map(change=>{
  const {action:type,operator:by,provider,id}=change
  const [day,time]=dates.format(change.time).split(' ')
  const paid = type==='入库' ? change.receiptPurchasedQuantity : null
  const receipt = paid == null ? null : [paid, change.after-change.before-paid]
  const states = type==='购买变更'
    ? (change.purchasedBefore ? [own,external] : [external,own])
    : receipt ? [own,external] : [provider ? external : own]
  const sites=[{warehouse:change.warehouse,siteBefore:change.before,siteAfter:change.after}]
  if (change.target) sites.push({warehouse:change.target,siteBefore:change.targetBefore,siteAfter:change.targetAfter})
  return sites.map((site,i)=>({
    ...site,index:id,key:id+'-'+i,day,time,type,by,tag:typeTags[type],provider,
    states,receipt,note:i===sites.length-1?change.note:'',
    direction:type==='调拨'?(i===0?'调出':'调入'):'',
    quantity:type==='购买变更'?change.purchaseQuantity:signed(site.siteAfter-site.siteBefore),
  }))
}))
const notedRows=computed(()=>rows.value.flat().filter(row=>row.note).map(row=>row.key))
const span:TableProps['rowspanAndColspan']=({row,col})=>
  row.direction==='调出' && ['when','type','party','operator'].includes(col.colKey || '') ? {rowspan:2} : {}
const columns=computed<PrimaryTableCol[]>(()=>[
  {colKey:'when',title:props.narrow?'时间 / 类型':'变动时间',width:props.narrow?96:props.compact?106:138},
  ...props.narrow?[]:[{colKey:'type',title:'变动类型',width:props.compact?102:116}],
  {colKey:'party',title:'装点猫购买',width:props.narrow?166:192},
  {colKey:'warehouse',title:'存放位置',width:props.narrow?140:190},
  {colKey:'delta',title:'变动量',width:props.narrow?60:78},
  {colKey:'balance',title:'变动前后',width:props.narrow?88:118},
  {colKey:'operator',title:'操作人',width:props.narrow?66:92},
])
</script>

<template>
  <DetailList class="movement-list" pin-header :data="rows" :loading="loading" :total="total" :filters="fields" :columns="columns" row-key="key" :span="span"
    :expanded-row-keys="notedRows" :compact="compact" empty="该规格暂无库存变动记录">
    <template #filter-period>
      <TDateRangePicker :key="dateFormat" :value="range" value-type="YYYY-MM-DD" :presets="presets" clearable
        :format="dateFormat" :title="range.join(' 至 ')" :placeholder="['开始','结束']"
        @change="panel.draft.period=$event?.length ? $event.join('|') : undefined"/>
    </template>
    <template #when="{row}">
      <div :data-change="row.index">{{row.day}}</div>
      <div class="detail-secondary" data-change-time>{{row.time}}</div>
      <TTag v-if="narrow" size="small" variant="light" v-bind="row.tag" data-type>{{row.type}}</TTag>
    </template>
    <template #type="{row}">
      <TTag variant="light" v-bind="row.tag" data-type>{{row.type}}</TTag>
    </template>
    <template #warehouse="{row}">
      <div class="movement-line">
        <span v-if="row.direction" class="detail-secondary" :data-direction="row.direction">{{row.direction}}</span>
        <span data-warehouse>{{row.warehouse}}</span>
      </div>
      <div v-if="row.provider" class="detail-secondary">供货方 · {{row.provider}}</div>
    </template>
    <template #party="{row}">
      <div class="purchase-flow" data-purchase-flow>
        <div v-for="(type,index) in row.states" :key="type" class="movement-line">
          <span v-if="row.type==='购买变更'" class="detail-secondary" data-purchase-stage>{{index===0?'变更前':'变更后'}}</span>
          <PurchaseStatus :type="type"/>
          <span v-if="row.receipt" data-receipt-quantity>{{row.receipt[index]}}</span>
        </div>
      </div>
    </template>
    <template #delta="{row}">
      <span data-delta :class="{'delta-in':row.siteAfter>row.siteBefore}">{{row.quantity}}</span>
    </template>
    <template #balance="{row}">
      <span class="balance-flow" data-stock-flow>
        <span>{{row.siteBefore}}</span><ArrowRightIcon aria-label="变为"/><span>{{row.siteAfter}}</span>
      </span>
    </template>
    <template #operator="{row}">{{row.by}}</template>
    <template #expandedRow="{row}">
      <div class="detail-secondary" :data-change-note="row.index">备注：{{row.note}}</div>
    </template>
  </DetailList>
</template>
