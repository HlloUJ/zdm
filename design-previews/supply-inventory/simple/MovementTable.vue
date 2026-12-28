<script setup lang="ts">
import { computed } from 'vue'
import { DateRangePicker as TDateRangePicker, Tag as TTag, type PrimaryTableCol, type TableProps, type TagProps } from 'tdesign-vue-next'
import { ArrowRightIcon } from 'tdesign-icons-vue-next'
import DetailList from './DetailList.vue'
import { useWorkspace, selectField } from './detailState'
import { displayTime } from './ledger'
import type { Change } from './stock'
import PurchaseStatus from './PurchaseStatus.vue'

const props=defineProps<{compact:boolean;narrow:boolean}>()
const {info,panel,scope}=useWorkspace()
const typeTags={
  入库:{theme:'success'},出库:{theme:'danger'},调拨:{theme:'primary'},盘点:{theme:'warning'},购买变更:{color:'#7232d1'},
} satisfies Record<Change['action'],Pick<TagProps,'theme'|'color'>>
const fields=[
  {key:'period',label:'变动时间'},
  selectField('type','变动类型',Object.keys(typeTags)),
]
const range=computed(()=>String(panel.value.draft.period || '').split('|').filter(Boolean))
const recent=(days:number)=>{
  const start=new Date()
  start.setDate(start.getDate()-days+1)
  return [start,new Date()]
}
const dateFormat=computed(()=>props.narrow ? 'MM/DD' : props.compact ? 'YY/MM/DD' : 'YYYY-MM-DD')
const presets={'今天':recent(1),'近7天':recent(7),'近30天':recent(30)}
const signed = (value:number)=>value>0?'+'+value:String(value)
const rows=computed(()=>{
  const [from,to]=String(scope.value.period || '').split('|')
  return info.value.product.history.flatMap((change,index)=>{
    const {action:type,by}=change
    const [day,time]=displayTime(change.time).split(' ')
    if ((from && day<from) || (to && day>to) || (scope.value.type && scope.value.type!==type)) return []
    const sites=change.action==='调拨' ? [change.from,change.to] : [change]
    return [sites.map((site,i)=>({
      ...site,index,key:index+'-'+i,day,time,type,by,tag:typeTags[type],
      note:i===sites.length-1 ? change.note : '',
      direction:type==='调拨' ? (i===0?'调出':'调入') : '',
      quantity:type==='购买变更' ? Math.abs(site.changes[0].delta) : signed(site.siteAfter-site.siteBefore),
      provider:site.changes.find(part=>part.provider)?.provider,
    }))]
  })
})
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
  <DetailList class="movement-list" pin-header :data="rows" :filters="fields" :columns="columns" row-key="key" :span="span"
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
        <div v-for="(part,index) in row.changes" :key="part.stockType" class="movement-line">
          <span v-if="row.type==='购买变更'" class="detail-secondary" data-purchase-stage>{{index===0?'变更前':'变更后'}}</span>
          <PurchaseStatus :type="part.stockType"/>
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
