<script setup lang="ts">
import {computed,ref,watch,nextTick} from 'vue'
import {Icon} from 'tdesign-icons-vue-next'
import Shell from '../Shell.vue'
import Summary from './Summary.vue'
import Ledger from './Ledger.vue'
import {salesActions} from '@/pages/order/prototype/resources'
import {products,basic,records,simpleLog,groups,simpleGroups,money,designs,type RecordRow,type Filter} from './sample'

const params=new URLSearchParams(location.search)
function version(){return [6,7,8,9,10].includes(Number(location.hash.slice(1)))?Number(location.hash.slice(1)):6}
const variant=ref(version()),complex=ref(!params.has('simple')),collapsed=ref(false),list=ref(false)
const key=(n:number)=>String(n).padStart(2,'0')
const number=computed(()=>complex.value?'XS1797471183343':'XS1797557615206')
const goods=computed(()=>complex.value?products:basic)
const total=computed(()=>goods.value.reduce((sum,x)=>sum+x.price*x.qty,0))
const events=computed(()=>complex.value?records:[simpleLog])
const choices=computed(()=>complex.value?groups:simpleGroups)
const tabs=computed(()=>['商品明细',...new Set(events.value.map(x=>x.tab))])
const tab=ref('商品明细'),selected=ref<Filter>(),expanded=ref<number[]>([])
const shown=computed(()=>goods.value.filter(g=>!selected.value||selected.value.ids.includes(g.id)))
const details=(id:number)=>events.value.filter(x=>x.items[id]).sort((a,b)=>b.time.localeCompare(a.time))
const preview=ref(''),dialog=ref(''),viewing=ref<RecordRow>()
const extra=computed(()=>salesActions.filter(([id])=>['copy','refund','cancel','terms',complex.value?'supply':'receipt'].includes(id)).map(([value,content])=>({value,content})))
function change(n:number){location.hash=key(n)}
window.addEventListener('hashchange',()=>variant.value=version())
function reset(){tab.value='商品明细';selected.value=undefined;expanded.value=[];list.value=false;collapsed.value=false;dialog.value='';window.scrollTo(0,0)}
watch([complex,variant],reset)
function choose(name:string){tab.value=name;selected.value=undefined;expanded.value=[]}
async function filter(item?:Filter){
 const clear=selected.value===item
 choose('商品明细')
 if(!clear) selected.value=item
 await nextTick()
 const top=document.querySelector('.workspace')?.getBoundingClientRect().top
 if(top!==undefined && top<130) window.scrollTo(0,0)
}
function locate(r:RecordRow){filter({name:r.id,ids:Object.keys(r.items).map(Number),tone:'active'})}
function expand(id:number){expanded.value=expanded.value.includes(id)?expanded.value.filter(x=>x!==id):[...expanded.value,id]}
function act(label:string,record?:RecordRow){viewing.value=record;dialog.value=label}
function openRecord(r:RecordRow){act(r.tab+'详情',r)}
function copyNumber(){navigator.clipboard.writeText(number.value).then(()=>act('已复制订单号'),()=>act('复制订单号'))}
</script>
<template>
<Shell>
 <template #review>
  <div class="tools" v-if="!params.has('capture')">
   <div class="row"><strong>第二轮设计</strong><span>{{designs[variant-6]}}</span></div>
   <div class="row"><t-button v-for="n in [6,7,8,9,10]" :key="n" size="small" :theme="variant===n?'primary':'default'" @click="change(n)">{{key(n)}}</t-button></div>
   <t-radio-group v-model="complex" variant="default-filled" size="small"><t-radio-button :value="true">复杂订单</t-radio-button><t-radio-button :value="false">简单订单</t-radio-button></t-radio-group>
  </div>
 </template>
 <div v-if="list" class="panel bar row"><strong>{{number}}</strong><span>{{complex?'刘先生':'林女士'}}</span><t-button class="push" @click="list=false">查看详情</t-button></div>
 <div v-else :class="['order','v'+variant,{simple:!complex,closed:collapsed}]">
  <header class="bar panel row">
   <t-button theme="default" variant="text" @click="list=true"><template #icon><Icon name="arrow-left"/></template>返回列表</t-button>
   <h1>{{number}}</h1>
   <t-button theme="default" variant="text" size="small" shape="square" aria-label="复制订单号" @click="copyNumber"><Icon name="file-copy"/></t-button>
   <t-tag :theme="complex?'primary':'warning'" variant="light">{{complex?'已确认':'待确认'}}</t-tag>
   <div class="push row">
    <t-button variant="outline" theme="default" @click="act(complex?'登记收款':'编辑订单')">{{complex?'登记收款':'编辑订单'}}</t-button>
    <t-button theme="primary" @click="act(complex?'安排发货':'确认订单')">{{complex?'安排发货':'确认订单'}}</t-button>
    <t-dropdown :options="extra" trigger="click" :min-column-width="210" @click="item=>act(String(item.content))">
     <t-button theme="default" variant="text">更多操作 <Icon name="chevron-down"/></t-button>
    </t-dropdown>
   </div>
  </header>

  <Summary :complex="complex" :collapsed="collapsed" :total="total" @toggle="collapsed=!collapsed" @receipt="act('登记收款')"/>

  <div class="overview panel">
    <div v-if="variant===7" class="ov-title row"><strong>履约概况</strong><span class="push small">{{goods.length}} 项商品</span></div>
    <div class="group" v-for="g in choices" :key="g.title">
     <strong class="row"><Icon v-if="variant!==6" :name="g.icon" size="17"/>{{g.title}}</strong>
     <div class="filters">
      <button v-for="o in g.options" :key="o.name" :aria-pressed="selected?.name===o.name" :class="['hit',o.tone]" @click="filter(o)"><Icon v-if="o.tone==='error'" name="error-circle-filled"/>{{o.name}}</button>
     </div>
    </div>
  </div>

  <section class="workspace panel">
   <nav v-if="variant===10" class="directory" aria-label="订单视图">
    <button v-for="(name,i) in tabs" :key="name" :aria-current="tab===name" @click="choose(name)">
     <Icon :name="['root-list','tools','wallet','undertake-delivery','vehicle','calendar','service','time'][complex?i:i?7:0]" size="17"/><span>{{name}}</span><span class="push">{{i?events.filter(r=>r.tab===name).length:goods.length}}</span>
    </button>
   </nav>
   <t-tabs v-else :value="tab" @change="v=>choose(String(v))">
     <t-tab-panel v-for="(name,i) in tabs" :key="name" :value="name">
       <template #label><div class="row"><span>{{name}}</span><span class="counter">{{i?events.filter(r=>r.tab===name).length:goods.length}}</span></div></template>
     </t-tab-panel>
   </t-tabs>
   <div class="sheet">
    <template v-if="tab==='商品明细'">
     <div v-if="selected" class="selection row">当前筛选 <t-tag theme="primary" variant="light">{{selected.name}}</t-tag> 匹配 {{shown.length}} 项 <t-button size="small" variant="text" theme="primary" @click="filter()">清除筛选</t-button></div>
     <div v-if="variant!==9" class="columns labels">
       <span>商品信息</span><span class="spec">规格</span><span class="unit">单价</span><span class="qty">数量</span><span class="amount">金额</span>
       <span v-if="variant!==8" class="progress">履约进度</span><span></span>
     </div>
     <div class="lines">
      <article v-for="p in shown" :key="p.id" :class="['line',{opened:expanded.includes(p.id)}]">
       <div class="columns">
        <div class="product row">
         <button class="thumb" @click="preview=p.img" :aria-label="'查看'+p.name+'大图'"><img :src="p.img" alt=""></button>
         <div><div class="name"><strong>{{p.name}}</strong> <t-tag v-if="p.custom" size="small" theme="primary" variant="light">定制</t-tag></div><span class="small">{{p.sku}}</span><span v-if="variant===9" class="small">　{{p.spec}}</span></div>
        </div>
        <span v-if="variant!==9" class="spec">{{p.spec}}</span>
        <span class="unit">{{money(p.price)}}</span>
        <span class="qty">{{variant===9?'× ':''}}{{p.qty}}</span>
        <strong class="amount">{{money(p.qty*p.price)}}</strong>
        <div class="progress">
          <span v-for="([label,tone],i) in p.steps" :key="label" :class="['step',tone]">
           <Icon v-if="tone==='error'" name="error-circle-filled"/>
           <Icon v-else-if="variant===10||variant===9" :name="tone==='done'?'check-circle':tone==='wait'?'time':'play-circle'"/>
           {{label}}
          </span>
        </div>
        <div class="expand">
         <t-button v-if="details(p.id).length" size="small" theme="primary" variant="text" :aria-expanded="expanded.includes(p.id)" @click="expand(p.id)">{{expanded.includes(p.id)?'收起':'展开'}}<Icon :name="expanded.includes(p.id)?'chevron-up':'chevron-down'"/></t-button>
        </div>
       </div>
       <Ledger v-if="expanded.includes(p.id)" :line="p.id" :rows="details(p.id)" @open="openRecord"/>
      </article>
     </div>
    </template>
    <Ledger v-else :rows="events.filter(r=>r.tab===tab)" @locate="locate" @open="openRecord"/>
   </div>
  </section>
 </div>
 <t-image-viewer v-if="preview" :images="[preview]" :visible="true" @close="preview=''"/>
 <t-dialog :visible="!!dialog" :header="dialog" :footer="false" @close="dialog=''">
  <div class="popup">
   <strong>{{number}}</strong>
   <template v-if="viewing">
    <div>{{viewing.id}}　{{viewing.time}}　<span :class="viewing.tone">{{viewing.state}}</span></div>
    <div>{{viewing.info}}</div>
    <div v-for="p of goods.filter(p=>viewing?.items[p.id])" :key="p.id">{{p.name}} × {{viewing.items[p.id]}}</div>
    <t-button v-if="Object.keys(viewing.items).length" @click="locate(viewing);dialog=''">定位商品</t-button>
   </template>
   <span v-else-if="!dialog.includes('复制订单号')">仅预览操作入口，未提交业务数据。</span>
   <t-button theme="default" @click="dialog=''">关闭</t-button>
  </div>
 </t-dialog>
</Shell>
</template>
