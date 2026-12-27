<script setup lang="ts">
import { computed } from 'vue'
import { DateRangePicker as TDateRangePicker, Tag as TTag, type PrimaryTableCol, type TableProps } from 'tdesign-vue-next'
import { ArrowRightIcon } from 'tdesign-icons-vue-next'
import DetailList from './DetailList.vue'
import { useWorkspace, selectField } from './detailState'
import { displayTime } from './ledger'
import DetailCopy from './DetailCopy.vue'
import PurchaseStatus from './PurchaseStatus.vue'

const props=defineProps<{compact:boolean;narrow:boolean}>()
const {info,panel,scope}=useWorkspace()
const fields=[
  {key:'period',label:'变动时间'},
  selectField('type','变动类型',['入库','出库','调拨','购买变更']),
  {key:'orderId',label:'订单ID'},
]
const range=computed(()=>String(panel.value.draft.period || '').split('|').filter(Boolean))
const recent=(days:number)=>{
  const start=new Date()
  start.setDate(start.getDate()-days+1)
  return [start,new Date()]
}
const dateFormat=computed(()=>props.narrow ? 'MM/DD' : props.compact ? 'YY/MM/DD' : 'YYYY-MM-DD')
const presets={'今天':recent(1),'近7天':recent(7),'近30天':recent(30)}
const rows=computed(()=>{
  const [from,to]=String(scope.value.period || '').split('|')
  const orderId=String(scope.value.orderId || '').trim()
  return info.value.product.history.flatMap((change,index)=>{
    const {action:type,by}=change
    const [day,time]=displayTime(change.time).split(' ')
    if ((from && day<from) || (to && day>to) || (scope.value.type && scope.value.type!==type) ||
        (orderId && !change.orderId?.includes(orderId))) return []
    const sites=change.action==='调拨' ? [change.from,change.to] : [change]
    return [sites.map((site,i)=>({
      ...site,index,key:index+'-'+i,day,time,type,by,orderId:change.orderId,
      note:i===sites.length-1 ? change.note : '',
      direction:type==='调拨' ? (i===0?'调出':'调入') : '',
      provider:site.changes.find(part=>part.provider)?.provider,
    }))]
  })
})
const notedRows=computed(()=>rows.value.flat().filter(row=>row.note || row.orderId).map(row=>row.key))
const span:TableProps['rowspanAndColspan']=({row,col})=>
  row.direction==='调出' && ['when','type','operator'].includes(col.colKey || '') ? {rowspan:2} : {}
const columns=computed<PrimaryTableCol[]>(()=>[
  {colKey:'when',title:props.narrow?'时间 / 类型':'变动时间',width:props.compact?106:138},
  ...props.narrow?[]:[{colKey:'type',title:'变动类型',width:props.compact?102:116}],
  {colKey:'warehouse',title:props.narrow?'位置 / 合计':'存放位置',width:props.narrow?142:190},
  {colKey:'party',title:'装点猫购买',width:props.narrow?106:120},
  {colKey:'delta',title:'变动量',width:props.narrow?66:78},
  {colKey:'balance',title:'变动前后',width:props.narrow?84:106},
  ...props.narrow?[]:[{colKey:'site',title:'位置合计',width:106}],
  {colKey:'operator',title:'操作人',width:props.narrow?76:92},
])
</script>

<template>
  <DetailList class="movement-list" :data="rows" :filters="fields" :columns="columns" row-key="key" :span="span"
    :expanded-row-keys="notedRows" :compact="compact" empty="该规格暂无库存变动记录">
    <template #filter-period>
      <TDateRangePicker :key="dateFormat" :value="range" value-type="YYYY-MM-DD" :presets="presets" clearable
        :format="dateFormat" :title="range.join(' 至 ')" :placeholder="['开始','结束']"
        @change="panel.draft.period=$event?.length ? $event.join('|') : undefined"/>
    </template>
    <template #when="{row}">
      <div :data-change="row.index">{{row.day}}</div>
      <div class="detail-secondary" data-change-time>{{row.time}}</div>
      <span v-if="narrow" class="detail-secondary" data-type>{{row.type}}</span>
    </template>
    <template #type="{row}">
      <TTag variant="light" :theme="row.type==='调拨'?'primary':row.type==='入库'?'success':'default'" data-type>{{row.type}}</TTag>
    </template>
    <template #warehouse="{row}">
      <div class="movement-place">
        <span v-if="row.direction" class="detail-secondary" :data-direction="row.direction">{{row.direction}}</span>
        <span data-warehouse>{{row.warehouse}}</span>
      </div>
      <div v-if="row.provider" class="detail-secondary">供货方 · {{row.provider}}</div>
      <div v-if="narrow" class="balance-flow detail-secondary" data-site-flow>
        {{row.siteBefore}}<template v-if="row.siteBefore!==row.siteAfter"><ArrowRightIcon aria-label="变为"/>{{row.siteAfter}}</template>
        <span v-else>不变</span>
      </div>
    </template>
    <template #party="{row}">
      <div class="change-pair">
        <PurchaseStatus v-for="part in row.changes" :key="part.stockType" :type="part.stockType"/>
      </div>
    </template>
    <template #delta="{row}">
      <div class="change-pair">
        <span v-for="part in row.changes" :key="part.stockType" data-delta :class="{'delta-in':part.delta>0}">
          {{part.delta>0?'+'+part.delta:part.delta}}
        </span>
      </div>
    </template>
    <template #balance="{row}">
      <div class="change-pair">
        <span v-for="part in row.changes" :key="part.stockType" class="balance-flow" data-stock-flow>
          {{part.before}}<ArrowRightIcon aria-label="变为"/>{{part.after}}
        </span>
      </div>
    </template>
    <template #site="{row}">
      <span class="balance-flow" data-site-flow>
        {{row.siteBefore}}<template v-if="row.siteBefore!==row.siteAfter"><ArrowRightIcon aria-label="变为"/>{{row.siteAfter}}</template>
        <span v-else class="detail-secondary">不变</span>
      </span>
    </template>
    <template #operator="{row}">{{row.by}}</template>
    <template #expandedRow="{row}">
      <div class="movement-meta detail-secondary">
        <div v-if="row.note" :data-change-note="row.index">备注：{{row.note}}</div>
        <span v-if="row.orderId" class="detail-number">订单ID：<span data-order-id>{{row.orderId}}</span><DetailCopy label="复制订单ID" :value="row.orderId"/></span>
      </div>
    </template>
  </DetailList>
</template>
