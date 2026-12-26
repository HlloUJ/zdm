<script setup lang="ts">
import { computed } from 'vue'
import { DateRangePicker as TDateRangePicker, Tag as TTag, type PrimaryTableCol } from 'tdesign-vue-next'
import { ArrowRightIcon } from 'tdesign-icons-vue-next'
import DetailList from './DetailList.vue'
import { useWorkspace, selectField } from './detailState'
import { displayTime } from './ledger'

const props=defineProps<{compact:boolean;narrow:boolean}>()
const {info,panel,matches,scope,filters,linked}=useWorkspace()
const fields=computed(()=>[
  {key:'period',label:'变动时间'},
  selectField('type','变动类型',['入库','出库','货主变更']),
  ...filters.value,
])
const range=computed(()=>String(panel.value.draft.period || '').split('|').filter(Boolean))
const recent=(days:number)=>{
  const start=new Date()
  start.setDate(start.getDate()-days+1)
  return [start,new Date()]
}
const dateFormat=computed(()=>props.narrow || linked.value ? 'MM/DD' : props.compact ? 'YY/MM/DD' : 'YYYY-MM-DD')
const presets={'今天':recent(1),'近7天':recent(7),'近30天':recent(30)}
const rows=computed(()=>{
  const [from,to]=String(scope.value.period || '').split('|')
  return info.value.product.history.flatMap((change,index)=>{
    const type=change.nextOwner ? '货主变更' : change.action
    const [day,time]=displayTime(change.time).split(' ')
    if (!matches(change) || (from && day<from) || (to && day>to) || (scope.value.type && scope.value.type!==type)) return []
    const changes=[{name:change.owner,before:change.before,after:change.after,delta:change.after-change.before}]
    if (change.nextOwner) changes.push({name:change.nextOwner,before:change.nextBefore,after:change.nextAfter,delta:change.amount})
    return [{...change,index,day,time,type,changes}]
  })
})
const columns=computed<PrimaryTableCol[]>(()=>[
  {colKey:'when',title:props.narrow?'时间 / 类型':'变动时间',width:props.compact?106:138},
  ...props.narrow?[]:[{colKey:'type',title:'变动类型',width:100}],
  {colKey:'warehouse',title:props.narrow?'仓库 / 本仓合计':'存放仓库',width:props.narrow?129:139},
  {colKey:'party',title:'货主',width:props.narrow?94:110},
  {colKey:'delta',title:'变动量',width:props.narrow?66:78},
  {colKey:'balance',title:'货主库存',width:props.narrow?90:106},
  ...props.narrow?[]:[{colKey:'site',title:'本仓合计',width:106}],
  {colKey:'operator',title:'操作人 / 备注',width:props.narrow?109:158},
])
</script>

<template>
  <DetailList :data="rows" :filters="fields" :columns="columns" row-key="index" :compact="compact" empty="该规格暂无库存变动记录">
    <template #filter-period>
      <TDateRangePicker :key="dateFormat" :value="range" value-type="YYYY-MM-DD" :presets="presets" clearable
        :format="dateFormat" :title="range.join(' 至 ')" :placeholder="['开始','结束']"
        @change="panel.draft.period=$event?.length ? $event.join('|') : undefined"/>
    </template>
    <template #when="{row}">
      <div :data-change="row.index">{{row.day}}</div>
      <div class="detail-secondary">{{row.time}}</div>
      <span v-if="narrow" class="detail-secondary" data-type>{{row.type}}</span>
    </template>
    <template #type="{row}">
      <TTag variant="light" :theme="row.nextOwner?'primary':row.action==='入库'?'success':'default'" data-type>{{row.type}}</TTag>
    </template>
    <template #warehouse="{row}">
      {{row.warehouse}}
      <div v-if="narrow" class="balance-flow detail-secondary" data-site-flow>
        {{row.siteBefore}}<template v-if="!row.nextOwner"><ArrowRightIcon aria-label="变为"/>{{row.siteAfter}}</template>
        <span v-else>不变</span>
      </div>
    </template>
    <template #party="{row}">
      <div class="change-pair"><span v-for="part in row.changes" :key="part.name">{{part.name}}</span></div>
    </template>
    <template #delta="{row}">
      <div class="change-pair">
        <span v-for="part in row.changes" :key="part.name" data-delta :class="{'delta-in':part.delta>0}">
          {{part.delta>0?'+'+part.delta:part.delta}}
        </span>
      </div>
    </template>
    <template #balance="{row}">
      <div class="change-pair">
        <span v-for="part in row.changes" :key="part.name" class="balance-flow" data-owner-flow>
          {{part.before}}<ArrowRightIcon aria-label="变为"/>{{part.after}}
        </span>
      </div>
    </template>
    <template #site="{row}">
      <span class="balance-flow" data-site-flow>
        {{row.siteBefore}}<template v-if="!row.nextOwner"><ArrowRightIcon aria-label="变为"/>{{row.siteAfter}}</template>
        <span v-else class="detail-secondary">不变</span>
      </span>
    </template>
    <template #operator="{row}">
      <div>{{row.by}}</div><div class="detail-secondary">{{row.note || '—'}}</div>
    </template>
  </DetailList>
</template>
