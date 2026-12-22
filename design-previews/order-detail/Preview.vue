<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import {Icon} from 'tdesign-icons-vue-next'
import Shell from './Shell.vue'
import Goods from './Goods.vue'
import Records from './Records.vue'
import {modules,money} from './model'

const modes=['横向标签','右侧摘要','左侧目录','订单动态','折叠分区']
const params=new URLSearchParams(location.search)
const plan=ref(Math.max(1,Math.min(5,Number(location.hash.slice(1))||1)))
const extended=ref(!params.has('current'))
const sections=computed(()=>extended.value?modules:modules.slice(0,1))
const tab=ref(0),filter=ref(0),open=ref([0]),list=ref(false)
const facts=computed(()=>[
 ['客户','刘先生'],['联系电话','159****0688'],['负责人','小乔'],['创建人','赵云'],['创建时间','2026-12-17 09:33'],
 ['发货进度',extended.value?'已发 5 / 共 9':'已发 0 / 共 9'],['定制商品','2 项（共 5 件）'],['异常','无异常']
])
const amounts=computed(()=>[['成交金额',money(15600)],['已收',money(extended.value?10000:0)],['待收',money(extended.value?5600:15600)]])
const summaries=['5 项，共 9 件','2 个包裹，1 个运输中，1 个已签收','1 条处理中']
function locationHash(i:number){location.hash='0'+i}
function reset(){ tab.value=0;filter.value=0; open.value=[0];list.value=false;window.scrollTo(0,0) }
watch([plan,extended],reset)
window.addEventListener('hashchange',()=>plan.value=Math.max(1,Math.min(5,Number(location.hash.slice(1))||1)))
function flip(i:number){open.value=open.value.includes(i)?open.value.filter(v=>v!==i):[...open.value,i]}
</script>
<template>
<Shell>
  <template #review>
    <div v-if="!params.has('capture')" class="tools">
      <div class="row"><strong>设计预览</strong><span class="minor push">{{modes[plan-1]}}</span></div>
      <div class="row"><t-button v-for="i in 5" :key="i" size="small" :theme="plan===i?'primary':'default'" @click="locationHash(i)">0{{i}}</t-button></div>
      <t-radio-group variant="default-filled" v-model="extended" size="small">
        <t-radio-button :value="false">当前订单</t-radio-button>
        <t-radio-button :value="true">扩展示例</t-radio-button>
      </t-radio-group>
    </div>
  </template>
  <div v-if="list" class="surface padded row"><strong>XS1797471183343</strong> 刘先生 <t-button class="push" @click="list=false">查看详情</t-button></div>
  <div v-else :key="plan+'-'+extended" :class="['detail','v'+plan,{simple:!extended}]">
    <div class="identity row">
      <t-button theme="default" variant="text" @click="list=true"><template #icon><Icon name="arrow-left"/></template>返回列表</t-button>
      <h1>XS1797471183343</h1>
      <t-tag :theme="extended?'primary':'warning'" variant="light">{{extended?'已确认':'待确认'}}</t-tag>
      <template v-if="plan===3 || plan===5">
        <span class="push">客户</span><strong>刘先生</strong><span>159****0688</span>
      </template>
      <span v-else-if="plan===4" class="push">创建时间　2026-12-17 09:33</span>
    </div>

    <div class="summary surface">
      <h2 v-if="plan===2">基本信息</h2>
      <div class="facts">
        <div v-for="[k,v] in facts.filter(([k])=>!([3,5].includes(plan)&&['客户','联系电话'].includes(k))&&!(plan===4&&k==='创建时间'))" :key="k" class="pair">
          <span>{{k}}</span><strong>{{v}}</strong>
        </div>
      </div>
      <div class="amounts">
        <div v-for="[k,v] in amounts" :key="k" class="pair"><span>{{k}}</span><strong>{{v}}</strong></div>
      </div>
    </div>

    <nav v-if="plan===3&&extended" class="surface directory" aria-label="订单内容">
      <button v-for="(s,i) in sections" :key="i" :aria-current="tab===i" @click="tab=i">
        <Icon :name="s.icon" size="18"/><span>{{s.label}}</span><span class="push">{{s.count}}</span>
      </button>
    </nav>
    <aside v-if="plan===4&&extended" class="surface activity">
      <h2>订单动态</h2>
      <t-radio-group variant="default-filled" size="small" v-model="filter">
        <t-radio-button :value="0">全部</t-radio-button><t-radio-button :value="1">物流信息</t-radio-button><t-radio-button :value="2">售后信息</t-radio-button>
      </t-radio-group>
      <Records :kind="filter" compact/>
    </aside>

    <div class="contents">
      <section v-if="plan===1||plan===3" class="surface tabbed">
        <t-tabs v-if="plan===1&&extended" v-model="tab">
          <t-tab-panel v-for="(s,i) in sections" :key="i" :value="i">
            <template #label><div class="row"><Icon :name="s.icon" size="18"/><span>{{s.label}}</span> <span>{{s.count}}</span></div></template>
          </t-tab-panel>
        </t-tabs>
        <div v-else class="section-head row"><h2>{{modules[tab].label}}</h2><span>{{summaries[tab]}}</span></div>
        <Goods v-if="tab===0" :extended="extended"/>
        <Records v-else :kind="tab"/>
      </section>
      <template v-else>
        <section v-for="(s,i) in (plan===4?modules.slice(0,1):sections)" :key="i" class="surface block">
          <div class="section-head row">
            <Icon v-if="plan===5" :name="s.icon" size="20"/>
            <h2><span>{{s.label}}</span></h2><span>{{summaries[i]}}</span>
            <t-button v-if="plan===5" class="push" theme="default" variant="text" :aria-expanded="open.includes(i)" @click="flip(i)">{{open.includes(i)?'收起':'展开'}} <Icon :name="open.includes(i)?'chevron-up':'chevron-down'"/></t-button>
          </div>
          <template v-if="plan!==5||open.includes(i)">
            <Goods v-if="!i" :extended="extended"/>
            <Records v-else :kind="i" compact/>
          </template>
        </section>
      </template>
    </div>
  </div>
</Shell>
</template>
