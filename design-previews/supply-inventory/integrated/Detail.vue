<script setup lang="ts">
import { computed,ref } from 'vue'
import {flows,locks,sites,numberText,type Product} from './model'
import Goods from '../Goods.vue'
import StockSummary from '../StockSummary.vue'
import SiteTable from '../SiteTable.vue'
const props=defineProps<{p:Product,mode:string,site?:number}>()
const emit=defineEmits(['close','ticket','trial','ship'])
const tab=ref(props.mode), selected=ref(props.site??-1)
const history=computed(()=>flows.filter(m=>m.p.id===props.p.id && (selected.value===-1||m.site===selected.value)))
const holding=computed(()=>locks.filter(m=>m.p.id===props.p.id && (selected.value===-1||m.site===selected.value)))
const summary=computed(()=>{
  const b=props.p.bins[selected.value]
  return b ? {...props.p,stock:b.stock,locked:b.locked,free:b.free}:props.p
})
</script>
<template>
 <t-drawer visible :close-btn="true" header="库存详情" :footer="false" size="min(760px, 100%)" @close="emit('close')">
  <div class="inventory content-column">
    <div class="split"><Goods :p="p" large/><t-tag variant="light">{{p.oversell?'允许超卖':'不允许超卖'}}</t-tag></div>
    <t-radio-group v-model="selected" variant="outline" aria-label="查看范围">
      <t-radio-button :value="-1">全部地点</t-radio-button>
      <t-radio-button v-for="s in sites" :key="s.id" :value="s.id">{{s.name}}</t-radio-button>
    </t-radio-group>
    <StockSummary :p="summary"/>
    <t-tabs v-model="tab">
      <t-tab-panel value="balance" label="地点分布"/>
      <t-tab-panel value="lock" label="锁定明细"/>
      <t-tab-panel value="flow" label="库存流水"/>
    </t-tabs>
    <template v-if="tab==='balance'">
      <SiteTable v-if="selected===-1" :p="p"/>
      <t-descriptions v-else :column="2" :bordered="true">
        <t-descriptions-item label="存放地点">{{sites[selected].name}}</t-descriptions-item>
        <t-descriptions-item label="负责人">{{sites[selected].owner}}</t-descriptions-item>
        <t-descriptions-item label="所在地区">{{sites[selected].region}}</t-descriptions-item>
        <t-descriptions-item label="类型">{{sites[selected].kind}}</t-descriptions-item>
      </t-descriptions>
      <p class="secondary">库存数量包含尚未发货的锁定数量。可售数量 = 库存数量 − 锁定数量。</p>
      <t-space><t-button theme="primary" @click="emit('ticket','入库',p,selected===-1?undefined:selected)">入库</t-button>
        <t-button theme="primary" variant="outline" @click="emit('ticket','出库',p,selected===-1?undefined:selected)">出库</t-button>
        <t-button variant="outline" theme="primary" @click="emit('trial',p)">跨仓试算</t-button></t-space>
    </template>
    <template v-if="tab==='lock'">
      <t-empty v-if="!holding.length" description="该范围暂无锁定库存"/>
      <t-card v-for="l in holding" :key="l.order" :title="l.order" :shadow="false">
        <template #actions><strong>锁定 {{l.qty}} {{p.unit}}</strong></template>
        <t-descriptions :column="2">
          <t-descriptions-item label="存放地点">{{sites[l.site].name}}</t-descriptions-item>
          <t-descriptions-item label="下单门店">{{l.from}}</t-descriptions-item>
          <t-descriptions-item label="锁定原因">{{l.cause}}</t-descriptions-item>
          <t-descriptions-item label="锁定时间">{{l.time}}</t-descriptions-item>
        </t-descriptions>
        <template #footer><t-link theme="primary" @click="emit('ship',l)">发货出库</t-link></template>
      </t-card>
    </template>
    <template v-if="tab==='flow'">
      <t-table row-key="key" size="small" :data="history.map(m=>({...m,key:m.time+m.ref+m.p.id}))"
        :columns="[{colKey:'move',title:'时间 / 类型',width:128},{colKey:'ref',title:'地点 / 关联单号',minWidth:150},
        {colKey:'actor',title:'操作人',width:86},{colKey:'ds',title:'库存变动',width:93,align:'right'},
        {colKey:'dl',title:'锁定变动',width:93,align:'right'},{colKey:'free',title:'可售余量',width:93,align:'right'}]">
        <template #move="{row}">{{row.kind}}<p class="minor">{{row.time}}</p></template>
        <template #ref="{row}">{{sites[row.site].name}}<p class="minor">{{row.ref}}</p></template>
        <template #ds="{row}">{{numberText(row.ds)}}</template>
        <template #dl="{row}">{{numberText(row.dl)}}</template>
        <template #empty><t-empty description="该范围暂无库存流水"/></template>
      </t-table>
    </template>
  </div>
 </t-drawer>
</template>
