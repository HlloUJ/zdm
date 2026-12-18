<script setup lang="ts">
import {computed,ref,nextTick,watch} from 'vue'
import type { TagProps } from 'tdesign-vue-next'
import {Icon} from 'tdesign-icons-vue-next'
import CopyIconButton from '@/components/CopyIconButton.vue'
import { AdminMediaPreviewDialog, adminFeedback } from '@/components/foundation'
import ClippedText from '../v12-r3/ClippedText.vue'
import ProductTags from '../v12-r5/ProductTags.vue'
import Shell from '../Shell.vue'
import Summary from '../v12-r6/Summary.vue'
import {money,type RecordRow,type Line} from '../v2/sample'
import {ledger,simpleLines,complexLines,shipped} from '../v3/model'
import {tickets, summarize} from '../v12-r5/after-sales'
import {salesActions} from '@/pages/order/prototype/resources'

// Exercise both truncation targets on the first custom item without changing the shared fixtures.
type PreviewLine = Line & { manualEntry?: boolean }
const params = new URLSearchParams(location.search)
const sampleName = '白灰纹大理石双盆浴室柜（双抽悬挂款）'
const sampleLines: PreviewLine[] = complexLines.map(p => p.id === 1 ? {
 ...p, manualEntry: true, name: params.get('long') === '1' ? sampleName + '搭配双镜柜与哑光岩板台面（1500 mm 白灰纹悬挂式双盆组合套装）' : sampleName,
 spec: '白灰纹 / 1500 mm / 双镜柜 / 哑光岩板台面'
} : p)
// Start with the item that has two exchanges and one return.
const reviewLines = [...sampleLines.slice(-1), ...sampleLines.slice(0, -1)]
const reviewEvents = [...ledger(true).filter(r => r.tab !== '售后记录'), ...tickets]
 .filter(r => !(params.get('emptyCustom') === '1' && r.tab === '定制记录' && r.items[4]))
const orders=[
 {number:'XS1797557615206',customer:'林女士',lines:simpleLines,events:ledger(false),sample:false},
 {number:'XS1797471183343',customer:'刘先生',lines:reviewLines,events:reviewEvents,sample:true}
]
const order=ref(orders[params.get('order')==='1' ? 0 : 1])
const goods=computed<PreviewLine[]>(()=>order.value.lines)
const events=computed(()=>order.value.events)
const number=computed(()=>order.value.number)
const total=computed(()=>goods.value.reduce((sum,p)=>sum+p.qty*p.price,0))
const count=computed(()=>goods.value.reduce((n,p)=>n+p.qty,0))
const list=ref(false)
const preview=ref(false),dialog=ref(''),viewing=ref<RecordRow[]>([])
const selected=ref(goods.value[0].id)
const item=computed(()=>goods.value.find(p=>p.id===selected.value)!)
const related=computed(()=>events.value.filter(e=>e.items[selected.value]))
const shipments = computed(() => related.value
 .filter(e => e.tab === '物流记录')
 .sort((a,b) => b.time.localeCompare(a.time))
 .map(e => {
  const [carrier, update] = e.info.split(' · ')
  return { ...e, carrier: update ? carrier : '', update: update || e.info }
 }))
const customRecords = computed(() => related.value
 .filter(e => e.tab === '定制记录')
 .sort((a,b) => b.time.localeCompare(a.time)))
const otherEvents = computed(() => related.value.filter(e => !['发货记录','物流记录','售后记录','定制记录'].includes(e.tab)))
const caseTags = {
 '退货': { theme: 'warning' },
 '换货': { theme: 'primary' },
 '维修': { color: '#6941b8' }
} satisfies Record<(typeof tickets)[number]['kind'], Pick<TagProps, 'theme' | 'color'>>
const summaries = computed(() => Object.fromEntries(goods.value.map(p => [p.id, summarize(events.value, p.id)])))
const current = computed(() => summaries.value[selected.value])
const detailTab = ref('after-sales')
watch(item, () => {
 detailTab.value = item.value.custom && !current.value.cases.length && customRecords.value.length ? 'custom' : 'after-sales'
}, { immediate: true })
const hasCases = computed(() => goods.value.some(p => summaries.value[p.id].cases.length))
const hasReturns = computed(() => goods.value.some(p => summaries.value[p.id].returned))
const sent=(p:Line)=>shipped(p,events.value)
const service=(p:Line)=>events.value.find(e=>e.tab==='安装记录'&&e.items[p.id])
const extra=salesActions.filter(([id])=>['copy','refund','cancel','terms','supply'].includes(id)).map(([value,content])=>({value,content}))
function act(label:string,rows:RecordRow[]=[]){viewing.value=rows;dialog.value=label}
async function copyNumber(){
 try {
  await navigator.clipboard.writeText(number.value)
  await adminFeedback.success('订单号已复制')
 } catch {
  await adminFeedback.error('复制失败，请重试')
 }
}
function openOrder(row:typeof orders[number]){
 order.value=row
 selected.value=row.lines[0].id
 list.value=false
 window.scrollTo(0,0)
}
function select(id:number){
 selected.value=id
}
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
   <t-button theme="default" variant="text" @click="list=true"><template #icon><Icon name="arrow-left"/></template>返回列表</t-button>
   <h1>
    <span>{{number}}</span><CopyIconButton :aria-label="'复制订单号 '+number" title="复制订单号" @click="copyNumber"/>
   </h1>
   <t-tag theme="primary" variant="light">已确认</t-tag>
   <div class="push row">
    <t-dropdown :options="extra" trigger="click" :min-column-width="210" @click="item=>act(String(item.content))">
     <t-button theme="default" variant="text">更多操作 <Icon name="chevron-down"/></t-button>
    </t-dropdown>
   </div>
  </header>

  <Summary :complex="order.sample" :total="total"/>

 <div class="columns">
  <section class="panel catalog" :class="{'with-cases':hasCases, 'with-returns':hasReturns}">
   <div class="row title"><h2>商品清单</h2><span class="sub">{{goods.length}} 项，共 {{count}} 件</span>
   </div>
   <div class="line labels"><span>商品信息</span><span>发货进度</span><span v-if="hasCases">售后</span><span v-if="hasReturns">已退数</span></div>
   <div role="listbox" aria-label="商品清单" aria-controls="product-detail">
    <div v-for="(p,i) in goods" :key="p.id" :id="'line-'+p.id" class="line product" role="option" :aria-selected="p.id===selected"
      :tabindex="p.id===selected?0:-1" @click="select(p.id)" @keydown.enter.prevent="select(p.id)" @keydown.space.prevent="select(p.id)"
      @keydown.down.prevent="move(i+1)" @keydown.up.prevent="move(i-1)" @keydown.home.prevent="move(0)" @keydown.end.prevent="move(goods.length-1)">
     <div class="intro">
      <img :src="p.img" alt=""/>
      <div class="identity">
       <div class="name"><ClippedText :text="p.name"/></div>
       <div class="sub spec"><ClippedText :text="p.spec"/></div>
       <ProductTags :product="p"/>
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
       <span class="case-summary">{{summaries[p.id].cases.length}} 次</span>
      </t-tooltip>
      <span v-else class="empty-count">—</span>
     </div>
     <span v-if="hasReturns" class="returned" :class="{'empty-count':!summaries[p.id].returned}">{{summaries[p.id].returned || '—'}}</span>
    </div>
   </div>
  </section>

  <section :key="item.id" id="product-detail" class="panel detail" aria-live="polite">
   <div class="title row"><h2>商品明细</h2></div>
   <div class="hero">
    <button class="photo" :aria-label="'查看'+item.name+'大图'" @click="preview=true"><img :src="item.img" alt=""/></button>
    <div class="description">
     <h3><ClippedText :text="item.name"/></h3>
     <div><span>商品编号</span>{{item.sku}}</div>
     <div class="detail-spec"><span>规格</span>{{item.spec}}</div>
     <ProductTags :product="item"/>
    </div>
    <div class="totals">
     <div><span>单价</span><b>{{money(item.price)}}</b></div>
     <div><span>数量</span><b>{{item.qty}}</b></div>
     <div><span>金额</span><strong>{{money(item.price*item.qty)}}</strong></div>
    </div>
   </div>
   <template v-for="r in otherEvents" :key="r.id">
    <section class="block">
      <div class="row"><h3>{{r.tab.replace('记录','信息')}}</h3><span :class="r.tone">{{r.state}}</span>
       <t-button class="push" theme="primary" variant="text" size="small" @click="act(r.tab,[r])">查看记录<Icon name="chevron-right"/></t-button>
      </div>
      <div class="note">{{r.info}}</div>
    </section>
   </template>
   <section v-if="!service(item)" class="case-history" aria-label="商品业务记录">
    <t-tabs v-model="detailTab" :key="item.id">
     <template v-if="detailTab==='after-sales' && current.active" #action>
      <div class="case-meta"><span class="wait">{{current.active}} 次处理中</span></div>
     </template>
     <t-tab-panel value="logistics" destroy-on-hide>
      <template #label><span class="case-label">物流</span></template>
      <t-empty v-if="!shipments.length" size="small" title="暂无物流信息"/>
      <div v-else class="case-line logistics-line labels">
       <span>物流单号</span><span>商品数量</span><span>物流状态</span><span>最新动态</span>
      </div>
      <div v-for="row in shipments" :key="row.id" class="case-line logistics-line logistics-row">
       <div>{{row.id}}<div v-if="row.carrier" class="sub">{{row.carrier}}</div></div>
       <span>{{row.items[item.id]}} 件</span>
       <span :class="row.tone">{{row.state}}</span>
       <div class="logistics-update">{{row.update}}<div class="sub">2026-{{row.time}}</div></div>
      </div>
     </t-tab-panel>
     <t-tab-panel value="after-sales" destroy-on-hide>
      <template #label><span class="case-label">售后 ({{current.cases.length}})</span></template>
      <t-empty v-if="!current.cases.length" size="small" title="暂无售后记录"/>
      <div v-else class="case-line labels"><span>售后单号</span><span>售后类型</span><span>数量</span><span>申请时间</span><span>状态</span><span>操作</span></div>
      <div v-for="r in current.cases" :key="r.id" class="case-line case-row">
       <span>{{r.id}}</span>
       <span class="case-kind">
        <t-tag size="small" variant="light" v-bind="caseTags[r.kind]">{{r.kind}}</t-tag>
       </span>
       <span>{{r.items[item.id]}} 件</span>
       <span>2026-{{r.time}}</span><span :class="r.tone==='active'?'wait':'done'">{{r.state}}</span>
       <span><t-button theme="primary" variant="text" size="small" @click="act('售后详情',[r])">详情</t-button></span>
      </div>
     </t-tab-panel>
     <t-tab-panel v-if="item.custom" value="custom" destroy-on-hide>
      <template #label><span class="case-label">定制</span></template>
      <div v-for="r in customRecords" :key="r.id" class="custom-record">
       <div class="row">
        <span class="custom-status" :class="r.tone">{{r.state}}</span>
        <span class="sub">更新于 2026-{{r.time}}</span>
        <t-button class="push" theme="primary" variant="text" size="small" @click="act(r.tab,[r])">查看记录<Icon name="chevron-right"/></t-button>
       </div>
       <div class="custom-note">{{r.info}}</div>
      </div>
      <t-empty v-if="!customRecords.length" size="small" title="暂无定制记录"/>
     </t-tab-panel>
    </t-tabs>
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
