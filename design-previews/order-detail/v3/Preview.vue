<script setup lang="ts">
import {computed,ref,watch,nextTick,onMounted,onUnmounted} from 'vue'
import {Icon} from 'tdesign-icons-vue-next'
import Shell from '../Shell.vue'
import Summary from '../v2/Summary.vue'
import Progress from './Progress.vue'
import {salesActions} from '@/pages/order/prototype/resources'
import {money,type Line,type RecordRow} from '../v2/sample'
import {complexLines,simpleLines,ledger,shipped,variants,type Stage} from './model'

const params=new URLSearchParams(location.search)
const version=()=>[11,12,13,14,15].includes(+location.hash.slice(1))?+location.hash.slice(1):11
const variant=ref(version()),complex=ref(!params.has('simple')),collapsed=ref(false),list=ref(false)
const number=computed(()=>complex.value?'XS1797471183343':'XS1797557615206')
const goods=computed(()=>complex.value?complexLines:simpleLines)
const total=computed(()=>goods.value.reduce((sum,x)=>sum+x.price*x.qty,0))
const events=computed(()=>ledger(complex.value))
const preview=ref(''),dialog=ref(''),viewing=ref<RecordRow[]>([])
const extra=salesActions.filter(([id])=>['copy','refund','cancel','terms','supply'].includes(id)).map(([value,content])=>({value,content}))
const recordTypes=computed(()=>[...new Set(events.value.map(e=>e.tab))].map(value=>({value,content:value})))
const selected=ref<number>()
const current=computed(()=>goods.value.find(p=>p.id===selected.value))
const idx=computed(()=>goods.value.findIndex(p=>p.id===selected.value))
const focal=()=>complex.value?3:2
function act(label:string,items:RecordRow[]=[]){viewing.value=items;dialog.value=label}
function inspect(s:Stage){act(s.title+'记录 · '+current.value?.name,s.records)}
function change(n:number){location.hash=String(n)}
function hide(){selected.value=undefined}
function move(n:number){const next=goods.value[idx.value+n]; if(next)pick(next)}
async function pick(p:Line){
 selected.value=selected.value===p.id?undefined:p.id
 await nextTick()
 if(!selected.value)return
 const el=document.querySelector(variant.value===15?'.mode15':'.goods-row.chosen')
 if(!el)return
 const bounds=el.getBoundingClientRect()
 const room=variant.value===14?(document.querySelector('.mode14')?.getBoundingClientRect().height||0)+20:variant.value===11?(document.querySelector('.mode11')?.getBoundingClientRect().height||0):0
 if(bounds.top<126) window.scrollBy(0,bounds.top-136)
 else if(bounds.bottom+room>innerHeight)window.scrollBy(0,Math.min(bounds.top-136,bounds.bottom+room-innerHeight+12))
}
function jump(id:number){dialog.value='';const item=goods.value.find(p=>p.id===id);if(item){hide();pick(item)}}
function onVersion(){variant.value=version()}
function defaults(){list.value=false;dialog.value='';collapsed.value=false;window.scrollTo(0,0)}
watch(complex,()=>{defaults();if(selected.value)selected.value=focal()})
watch(variant,()=>{defaults();})
function key(e:KeyboardEvent){if(e.key==='Escape'&&!dialog.value&&!preview.value)hide()}
function outside(e:MouseEvent){
 if(variant.value===13&&!dialog.value&&!(e.target as HTMLElement).closest('.progress-view,.pick,.tools,.t-dialog,.t-dialog__ctx'))hide()
}
onMounted(()=>{
 if(params.has('custom')&&complex.value)selected.value=1;else if(params.has('selected'))selected.value=focal()
 window.addEventListener('hashchange',onVersion)
 document.addEventListener('keydown',key)
 document.addEventListener('pointerdown',outside)
})
onUnmounted(()=>{
 window.removeEventListener('hashchange',onVersion)
 document.removeEventListener('keydown',key)
 document.removeEventListener('pointerdown',outside)
})
function copyNumber(){navigator.clipboard.writeText(number.value).then(()=>act('已复制订单号'),()=>act('复制订单号'))}
const progressProps=computed(()=>({mode:variant.value,rows:events.value,index:idx.value,count:goods.value.length}))
const progressEvents={close:hide,step:move,inspect}
</script>
<template>
<Shell>
 <template #review>
  <div class="tools" v-if="!params.has('capture')">
    <div class="row"><strong>第三轮设计</strong><span>{{variants[variant-11]}}</span></div>
    <div class="row"><t-button v-for="n in [11,12,13,14,15]" :key="n" size="small" :theme="variant===n?'primary':'default'" @click="change(n)">{{n}}</t-button></div>
    <t-radio-group v-model="complex" variant="default-filled" size="small"><t-radio-button :value="true">复杂订单</t-radio-button><t-radio-button :value="false">简单订单</t-radio-button></t-radio-group>
    <t-button theme="default" variant="outline" size="small" @click="current?hide():jump(focal())">{{current?'取消选中':'选中示例商品'}}</t-button>
  </div>
 </template>
 <div v-if="list" class="panel bar row"><strong>{{number}}</strong><span>{{complex?'刘先生':'林女士'}}</span><t-button class="push" @click="list=false">查看详情</t-button></div>
 <div v-else :class="['order','v'+variant,{simple:!complex,closed:collapsed}]">
  <header class="bar panel row">
   <t-button theme="default" variant="text" @click="hide();list=true"><template #icon><Icon name="arrow-left"/></template>返回列表</t-button>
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

  <Summary :complex="complex" :collapsed="collapsed" :total="total" @toggle="collapsed=!collapsed" @receipt="act('登记收款')"/>


 <section class="goods panel" :class="{split:variant===12&&current,focus:variant===15&&current}">
   <div class="grid">
    <div class="row goods-title">
     <template v-if="variant===15&&current">
      <t-button size="small" theme="default" variant="text" @click="hide"><Icon name="chevron-left"/>返回商品明细</t-button>
     </template>
     <template v-else><h2>商品明细</h2><span class="sub">{{goods.length}} 项，共 {{goods.reduce((n,p)=>n+p.qty,0)}} 件</span></template>
     <t-dropdown trigger="click" :options="recordTypes" @click="r=>act(String(r.value),events.filter(e=>e.tab===r.value))">
       <t-button size="small" class="push" variant="text" theme="default"><Icon name="time"/>订单记录<Icon name="chevron-down"/></t-button>
     </t-dropdown>
    </div>
    <template v-if="variant===15&&current">
     <div class="strip">
      <button v-for="p in goods" :key="p.id" :aria-pressed="p.id===selected" :title="p.name" :aria-label="'切换至'+p.name" @click="p.id!==selected&&pick(p)"><img :src="p.img" alt=""></button>
     </div>
     <Progress :item="current" v-bind="progressProps" v-on="progressEvents"/>
    </template>
    <template v-else>
     <div class="columns labels"><span>商品信息</span><span class="spec">规格</span><span class="num">单价</span><span class="num">数量</span><span class="num">金额</span><span class="shipment">发货进度</span><span></span></div>
     <template v-for="p in goods" :key="p.id">
      <div class="columns goods-row" :class="{chosen:p.id===selected}" :data-id="p.id">
       <div class="row product">
        <button class="picture" :aria-label="'查看'+p.name+'大图'" @click="preview=p.img"><img :src="p.img" alt=""></button>
        <div>
         <div class="name"><strong>{{p.name}}</strong><t-tag v-if="p.custom" size="small" theme="primary" variant="light">定制</t-tag><Icon v-if="p.id===1" class="alert" name="error-circle-filled" title="存在异常" aria-label="存在异常"/></div>
         <div class="sub">{{p.sku}}<span class="short-spec">　{{p.spec}}</span></div>
        </div>
       </div>
       <div class="spec">{{p.spec}}</div>
       <span class="num">{{money(p.price)}}</span><span class="num">{{p.qty}}</span>
       <strong class="num">{{money(p.price*p.qty)}}</strong>
       <div class="shipment">{{p.id===5?'已预约':shipped(p,events)?'已发 '+shipped(p,events)+' / '+p.qty:'未发货'}}</div>
       <div class="pick">
        <t-popup v-if="variant===13 && p.id===selected" :key="number+p.id" placement="left" :visible="true" trigger="click" show-arrow :destroy-on-close="true">
          <t-button variant="text" size="small" theme="primary" :aria-expanded="selected===p.id" @click="pick(p)">{{selected===p.id?'收起':'查看进展'}}<Icon name="chevron-left"/></t-button>
          <template #content><Progress :item="p" v-bind="progressProps" v-on="progressEvents"/></template>
        </t-popup>
        <t-button v-else variant="text" size="small" :theme="selected===p.id?'default':'primary'" :aria-expanded="selected===p.id" @click="pick(p)">{{selected===p.id?'收起':'查看进展'}}<Icon :name="selected===p.id?'chevron-up':variant===11?'chevron-down':variant===13?'chevron-left':'chevron-right'"/></t-button>
       </div>
      </div>
      <Progress v-if="variant===11&&p.id===selected" :item="p" v-bind="progressProps" v-on="progressEvents"/>
     </template>
    </template>
   </div>
   <Progress v-if="variant===12&&current" :item="current" v-bind="progressProps" v-on="progressEvents"/>
 </section>
 <Progress v-if="variant===14&&current" :item="current" v-bind="progressProps" v-on="progressEvents"/>
 </div>
 <t-image-viewer v-if="preview" :images="[preview]" :visible="true" @close="preview=''"/>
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
