<script setup lang="ts">
import {computed,ref,nextTick} from 'vue'
import {Icon} from 'tdesign-icons-vue-next'
import { AdminMediaPreviewDialog } from '@/components/foundation'
import ClippedText from '../v12-r3/ClippedText.vue'
import Shell from '../Shell.vue'
import Summary from '../v2/Summary.vue'
import {money,type RecordRow,type Line} from '../v2/sample'
import {ledger,simpleLines,complexLines,shipped} from '../v3/model'
import {tickets, summarize} from './after-sales'
import {salesActions} from '@/pages/order/prototype/resources'

// Exercise both truncation targets on the first custom item without changing the shared fixtures.
const sampleLines = complexLines.map(p => p.id === 1 ? {
 ...p, name: '白灰纹大理石双盆浴室柜（双抽悬挂款）', spec: '白灰纹 / 1500 mm / 双镜柜 / 哑光岩板台面'
} : p)
// Start with the item that has two exchanges and one return.
const reviewLines = [...sampleLines.slice(-1), ...sampleLines.slice(0, -1)]
const reviewEvents = [...ledger(true).filter(r => r.tab !== '售后记录'), ...tickets]
const orders=[
 {number:'XS1797557615206',customer:'林女士',lines:simpleLines,events:ledger(false),sample:false},
 {number:'XS1797471183343',customer:'刘先生',lines:reviewLines,events:reviewEvents,sample:true}
]
const order=ref(orders[new URLSearchParams(location.search).get('order')==='1' ? 0 : 1])
const goods=computed(()=>order.value.lines)
const events=computed(()=>order.value.events)
const number=computed(()=>order.value.number)
const total=computed(()=>goods.value.reduce((sum,p)=>sum+p.qty*p.price,0))
const parcels=computed(()=>events.value.filter(e=>e.tab==='物流记录'))
const packagesInTransit=computed(()=>parcels.value.filter(e=>e.state==='运输中').length)
const count=computed(()=>goods.value.reduce((n,p)=>n+p.qty,0))
const list=ref(false),collapsed=ref(false),showPackages=ref(false)
const preview=ref(false),dialog=ref(''),viewing=ref<RecordRow[]>([])
const selected=ref(goods.value[0].id)
const item=computed(()=>goods.value.find(p=>p.id===selected.value)!)
const related=computed(()=>events.value.filter(e=>e.items[selected.value] && e.tab!=='物流记录'))
const dispatches=computed(()=>related.value.filter(e=>e.tab==='发货记录'))
const otherEvents=computed(()=>related.value.filter(e=>e.tab!=='发货记录'))
const summaries = computed(() => Object.fromEntries(goods.value.map(p => [p.id, summarize(events.value, p.id)])))
const current = computed(() => summaries.value[selected.value])
const hasCases = computed(() => goods.value.some(p => summaries.value[p.id].cases.length))
const hasReturns = computed(() => goods.value.some(p => summaries.value[p.id].returned))
const sent=(p:Line)=>shipped(p,events.value)
const service=(p:Line)=>events.value.find(e=>e.tab==='安装记录'&&e.items[p.id])
const warning=(p:Line)=>events.value.some(e=>e.items[p.id]&&e.tone==='error'&&e.tab!=='物流记录')
const extra=salesActions.filter(([id])=>['copy','refund','cancel','terms','supply'].includes(id)).map(([value,content])=>({value,content}))
const recordTypes=computed(()=>[...new Set(events.value.map(e=>e.tab))].map(value=>({value,content:value})))
function act(label:string,rows:RecordRow[]=[]){viewing.value=rows;dialog.value=label}
function copyNumber(){navigator.clipboard.writeText(number.value).then(()=>act('已复制订单号'),()=>act('复制订单号'))}
function openOrder(row:typeof orders[number]){
 order.value=row
 selected.value=row.lines[0].id
 showPackages.value=false
 collapsed.value=false
 list.value=false
 window.scrollTo(0,0)
}
function select(id:number){selected.value=id}
function move(index:number){
 const next=goods.value[index]
 if(!next)return
 select(next.id)
 document.getElementById('line-'+next.id)?.focus()
}
async function jump(id:number){
 dialog.value=''
 select(id)
 await nextTick()
 document.getElementById('line-'+id)?.scrollIntoView({block:'nearest'})
}
const orderSection=ref('')
const expandedRows=computed(()=>events.value.filter(e=>e.tab===orderSection.value))
function showHistory(tab:string){
 if(tab==='发货记录'||tab==='物流记录'){
   if(tab==='物流记录'){showPackages.value=true;orderSection.value=''}
   else {showPackages.value=false;orderSection.value=tab}
   window.scrollTo(0,0)
 }else act(tab,events.value.filter(e=>e.tab===tab))
}
</script>
<template>
<Shell>
 <div v-if="list" class="panel orders">
   <div v-for="o of orders" :key="o.number" class="row">
     <strong>{{o.number}}</strong>{{o.customer}}<span>{{o.lines.length}} 项</span>
     <t-button class="push" @click="openOrder(o)">查看详情</t-button>
   </div>
 </div>
 <div v-else class="order">
  <header class="bar panel row">
   <t-button theme="default" variant="text" @click="orderSection='';list=true"><template #icon><Icon name="arrow-left"/></template>返回列表</t-button>
   <h1>{{number}}</h1>
   <t-button theme="default" variant="text" size="small" shape="square" aria-label="复制订单号" @click="copyNumber"><Icon name="file-copy"/></t-button>
   <t-tag theme="primary" variant="light">已确认</t-tag>
   <div class="push row">
    <t-button variant="outline" theme="default" @click="act('登记收款')">登记收款</t-button>
    <t-button theme="primary" @click="act('安排发货')">安排发货</t-button>
    <t-dropdown :options="extra" trigger="click" :min-column-width="210" @click="item=>act(String(item.content))">
     <t-button theme="default" variant="text">更多操作 <Icon name="chevron-down"/></t-button>
    </t-dropdown>
   </div>
  </header>


 <Summary :complex="order.sample" :collapsed="collapsed" :total="total" @toggle="collapsed=!collapsed" @receipt="act('登记收款')"/>
 <section v-if="parcels.length" class="shipping panel">
   <div class="row overview">
     <Icon name="vehicle" size="18"/><strong>物流信息</strong>
     <span>共 {{parcels.length}} 个包裹</span>
     <span class="active" v-if="packagesInTransit">运输中 {{packagesInTransit}}</span>
     <span v-if="parcels.length>packagesInTransit">已签收 {{parcels.length-packagesInTransit}}</span>
     <span class="latest">{{parcels[0].time}}　{{parcels[0].info}}</span>
     <t-button theme="primary" size="small" variant="text" class="push" :aria-expanded="showPackages" @click="showPackages=!showPackages;orderSection=''">
      {{showPackages?'收起物流':'查看物流'}}<Icon :name="showPackages?'chevron-up':'chevron-down'"/>
     </t-button>
   </div>
   <div v-if="showPackages || orderSection" class="shipment-log">
    <div v-if="orderSection" class="row"><strong>发货记录</strong><t-button class="push" theme="default" variant="text" size="small" @click="orderSection=''">收起发货记录</t-button></div>
    <div class="package" v-for="r of (showPackages?parcels:expandedRows)" :key="r.id">
      <span>{{r.time}}</span><strong>{{r.id}}</strong><span :class="r.tone">{{r.state}}</span>
      <div>{{r.info}}<div class="sub">{{goods.filter(p=>r.items[p.id]).map(p=>p.name+' × '+r.items[p.id]).join('　')}}</div></div>
    </div>
   </div>
 </section>

 <div class="columns">
  <section class="panel catalog" :class="{'with-cases':hasCases, 'with-returns':hasReturns}">
   <div class="row title"><h2>商品清单</h2><span class="sub">{{goods.length}} 项，共 {{count}} 件</span>
    <t-dropdown trigger="click" :options="recordTypes" @click="r=>showHistory(String(r.value))">
     <t-button size="small" class="push" variant="text" theme="default"><Icon name="time"/> 订单记录 <Icon name="chevron-down"/></t-button>
    </t-dropdown>
   </div>
   <div class="line labels"><span>商品信息</span><span>发货进度</span><span v-if="hasCases">售后</span><span v-if="hasReturns">已退数量</span></div>
   <div role="listbox" aria-label="商品清单" aria-controls="product-detail">
    <div v-for="(p,i) in goods" :key="p.id" :id="'line-'+p.id" class="line product" role="option" :aria-selected="p.id===selected"
      :tabindex="p.id===selected?0:-1" @click="select(p.id)" @keydown.enter.prevent="select(p.id)" @keydown.space.prevent="select(p.id)"
      @keydown.down.prevent="move(i+1)" @keydown.up.prevent="move(i-1)" @keydown.home.prevent="move(0)" @keydown.end.prevent="move(goods.length-1)">
     <div class="intro">
      <img :src="p.img" alt=""/>
      <div class="identity">
       <div class="name"><ClippedText :text="p.name"/>
        <Icon v-if="warning(p)" name="error-circle-filled" aria-label="存在异常" title="存在异常" class="error"/>
       </div>
       <div class="sub spec"><t-tag v-if="p.custom" size="small" theme="primary" variant="light">定制</t-tag><ClippedText :text="p.spec"/></div>
      </div>
     </div>
     <span v-if="service(p)" class="progress">{{service(p)?.state}}</span>
     <span v-else-if="sent(p)" class="progress shipped" :aria-label="'已发 '+sent(p)+' 件，共 '+p.qty+' 件'"><span class="sent-count">{{sent(p)}}</span> / {{p.qty}}</span>
     <span v-else class="progress unsent" :aria-label="'未发，共 '+p.qty+' 件'">未发</span>
     <div v-if="hasCases" class="case-count">
      <t-tooltip v-if="summaries[p.id].cases.length" placement="bottom" :delay="120" destroy-on-close>
       <template #content>
        <div class="case-tip">
         <strong>售后共 {{summaries[p.id].cases.length}} 次</strong>
         <div v-for="g in summaries[p.id].groups" :key="g.kind">
          <span>{{g.kind}}</span><span>{{g.total}} 次</span><span>{{g.pending ? g.pending+' 次处理中' : '已完成'}}</span>
         </div>
        </div>
       </template>
       <span class="case-summary">{{summaries[p.id].cases.length}} 次<em v-if="summaries[p.id].active">{{summaries[p.id].active>1 ? summaries[p.id].active+' 单处理中' : '处理中'}}</em></span>
      </t-tooltip>
      <span v-else class="empty-count">—</span>
     </div>
     <span v-if="hasReturns" class="returned" :class="{'empty-count':!summaries[p.id].returned}">{{summaries[p.id].returned || '—'}}</span>
    </div>
   </div>
  </section>

  <section id="product-detail" class="panel detail" aria-live="polite">
   <div class="title row"><h2>商品明细</h2></div>
   <div class="hero">
    <button class="photo" :aria-label="'查看'+item.name+'大图'" @click="preview=true"><img :src="item.img" alt=""/></button>
    <div class="description">
     <div class="row"><h3>{{item.name}}</h3><t-tag v-if="item.custom" size="small" theme="primary" variant="light">定制</t-tag></div>
     <div><span>商品编号</span>{{item.sku}}</div><div><span>规格</span>{{item.spec}}</div>
    </div>
    <div class="totals">
     <div><span>单价</span><b>{{money(item.price)}}</b></div>
     <div><span>数量</span><b>{{item.qty}}</b></div>
     <div><span>金额</span><strong>{{money(item.price*item.qty)}}</strong></div>
    </div>
   </div>
   <template v-for="r in otherEvents.filter(e=>e.tab!=='售后记录')" :key="r.id">
    <section class="block">
      <div class="row"><h3>{{r.tab.replace('记录','信息')}}</h3><span :class="r.tone">{{r.state}}</span>
       <t-button class="push" theme="primary" variant="text" size="small" @click="act(r.tab,[r])">查看记录<Icon name="chevron-right"/></t-button>
      </div>
      <div class="note">{{r.info}}</div>
    </section>
   </template>
   <section class="block sends" v-if="!service(item)">
    <div class="row">
     <h3>发货信息</h3>
     <span v-if="sent(item)">已发 {{sent(item)}} 件</span>
     <span v-if="item.qty>sent(item)" class="wait">待发 {{item.qty-sent(item)}} 件</span>
    </div>
    <template v-if="dispatches.length">
     <div class="dispatch labels"><span>发货单号</span><span>发货时间</span><span>发货数量</span></div>
     <div v-for="r in dispatches" :key="r.id" class="dispatch batch">
       <span>{{r.id}}</span><span>2026-{{r.time}}</span><span>{{r.items[item.id]}} 件</span>
     </div>
    </template>
    <div v-else class="note">暂无发货记录</div>
   </section>
   <section v-if="current.cases.length" class="block case-history">
    <div class="row">
     <h3>售后信息</h3>
     <span class="sub">共 {{current.cases.length}} 次</span>
     <span v-if="current.active" class="wait">{{current.active}} 次处理中</span>
     <span v-if="current.returned">已退 {{current.returned}} 件</span>
    </div>
    <div class="case-line labels"><span>售后单号</span><span>售后类型</span><span>数量</span><span>申请时间</span><span>状态</span><span>操作</span></div>
    <div v-for="r in current.cases" :key="r.id" class="case-line case-row">
     <span>{{r.id}}</span><span>{{r.kind}}</span><span>{{r.items[item.id]}} 件</span>
     <span>2026-{{r.time}}</span><span :class="r.tone==='active'?'wait':'done'">{{r.state}}</span>
     <span><t-button theme="primary" variant="text" size="small" @click="act('售后详情',[r])">详情</t-button></span>
    </div>
   </section>
  </section>
 </div>
 </div>
 <AdminMediaPreviewDialog v-model:visible="preview" :header="item.name">
  <img v-if="preview" :src="item.img" :alt="item.name"/>
 </AdminMediaPreviewDialog>
 <t-dialog :visible="!!dialog" :header="dialog" :footer="false" width="560px" @close="dialog=''">
   <div class="popup">
    <template v-if="viewing.length">
      <section v-for="e in viewing" :key="e.id" class="record">
       <div class="row"><strong>{{e.state}}</strong><span class="sub push">{{e.time}}</span></div>
       <div class="sub">{{e.id}}</div><div>{{e.info}}</div>
       <div v-for="p in goods.filter(g=>e.items[g.id])" :key="p.id" class="row">
        <span>{{p.name}}　× {{e.items[p.id]}}</span>
        <t-button v-if="selected!==p.id" class="push" size="small" theme="primary" variant="text" @click="jump(p.id)">定位商品</t-button>
       </div>
      </section>
    </template>
    <template v-else><strong>{{number}}</strong><span v-if="!dialog.includes('复制订单号')">仅预览操作入口，未提交业务数据。</span></template>
    <t-button theme="default" @click="dialog=''">关闭</t-button>
   </div>
 </t-dialog>
</Shell>
</template>
