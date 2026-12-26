<script setup lang="ts">
import {computed,reactive,ref,shallowRef} from 'vue'
import {siteOptions,sites,reasons,preview,problem,post,locks,heldBy,type Draft,type Sheet} from './model'
import Goods from '../Goods.vue'
import Picker from './Picker.vue'
import PostedLines from './PostedLines.vue'

const props=defineProps<{initial:Draft}>()
const emit=defineEmits(['back','result','again'])
const draft=reactive(props.initial)
const direction=draft.direction
const incoming=direction==='入库'
const step=ref(0), picker=ref(false), saved=shallowRef<Sheet|null>(null), discard=ref(false)
const stageNames=['填写'+direction+'单','核对明细',direction+'完成']
const shipping=computed(()=>draft.kind==='发货出库')
const loc=computed(()=>sites[draft.site])
const rows=computed(()=>preview(draft))
const issue=computed(()=>problem(draft))
const lock=computed(()=>heldBy(draft.order))
const orderOptions=computed(()=>locks.map(l=>({value:l.order,label:l.order+' · '+l.from+' · '+l.p.name+' / '+l.p.spec+' · '+sites[l.site].name+'锁定 '+l.qty+' '+l.p.unit})))
const options=computed(()=>reasons[direction].map(value=>({value,label:value,disabled:value==='发货出库'&&!locks.length})))
const changes=computed(()=>{
  const units=new Map<string,number>()
  rows.value.forEach(({p,qty,error})=>{if(!error)units.set(p.unit,(units.get(p.unit)||0)+qty)})
  return Array.from(units,([unit,n])=>n+' '+unit).join('、')
})
const columns=computed(()=>[
  {colKey:'sku',title:'商品信息',minWidth:236},
  {colKey:'spec',title:'销售规格',width:156},
  {colKey:'stock',title:'当前库存',align:'right',width:104},
  {colKey:'locked',title:shipping.value?'本单锁定':'锁定数量',align:'right',width:108},
  {colKey:'free',title:'当前可售',align:'right',width:108},
  {colKey:'qty',title:direction+'数量',align:'center',width:201},
  {colKey:'after',title:direction+'后库存',align:'right',width:116},
  {colKey:'result',title:direction+'后可售',align:'right',width:116},
  ...(!step.value&&!shipping.value?[{colKey:'op',title:'操作',align:'center',width:82}]:[])
])
let ordinary:{site:number;lines:Draft['lines']}|undefined
function setKind(kind:string){
  if(kind==='发货出库'&&!shipping.value){
    ordinary={site:draft.site,lines:draft.lines}
    draft.order='';draft.lines=[]
  }else if(kind!=='发货出库'&&shipping.value){
    draft.order='';draft.site=ordinary?.site??draft.site;draft.lines=ordinary?.lines??[]
  }
  draft.kind=kind
}
function chooseOrder(order:string){
  const current=heldBy(order)
  if(!current)return
  draft.order=order
  draft.site=current.site
  draft.lines=[{sku:current.p.id,qty:current.qty}]
}
function add(ids:string[]){
  for(const sku of ids)if(!draft.lines.some(l=>l.sku===sku))draft.lines.push({sku,qty:1})
  picker.value=false
}
function go(i:number){step.value=i;window.scrollTo({top:0,behavior:'instant'})}
function submit(){
  if(step.value!==1||issue.value||saved.value)return
  saved.value=post(draft)
  go(2)
}
function back(){
  if(step.value===1)return go(0)
  if(step.value===0&&(draft.lines.length||draft.note.trim()||ordinary?.lines.length))discard.value=true
  else emit('back')
}
</script>
<template>
 <section class="editor">
  <div class="surface editor-title">
    <div class="split">
      <div class="sheet-buttons">
        <t-button theme="default" variant="text" shape="square" aria-label="返回" @click="back"><t-icon name="arrow-left" size="20px"/></t-button>
        <h2>{{step===2?direction+'单详情':'新增'+direction+'单'}}</h2>
      </div>
      <span class="secondary">演示数据 · 仅在当前页面生效</span>
    </div>
    <div class="steps"><t-steps :current="step" readonly :options="stageNames.map(title=>({title}))"/></div>
  </div>
  <template v-if="!saved">
    <section class="surface">
      <h3 class="form-section-title">基本信息</h3>
      <t-form v-if="!step" :data="draft" :label-width="104" colon>
        <div class="form-grid sheet-fields">
          <t-form-item :label="direction+'类型'" required-mark>
            <t-select :value="draft.kind" :options="options" :placeholder="'请选择'+direction+'类型'" @change="setKind"/>
          </t-form-item>
          <t-form-item :label="direction+'地点'" required-mark>
            <t-select v-if="!shipping" v-model="draft.site" :options="siteOptions" :placeholder="'请选择'+direction+'地点'"/>
            <span v-else>{{lock?loc.name:'选择订单后自动带出'}}</span>
          </t-form-item>
          <t-form-item class="span-two" v-if="shipping" label="锁定订单" required-mark>
            <t-select :value="draft.order||undefined" filterable :options="orderOptions" placeholder="请选择锁定订单" @change="chooseOrder"/>
          </t-form-item>
          <t-form-item class="span-two" label="备注">
            <t-input v-model="draft.note" placeholder="请输入备注" clearable :maxlength="120"/>
          </t-form-item>
        </div>
      </t-form>
      <t-descriptions v-else :column="3" :bordered="true">
        <t-descriptions-item :label="direction+'类型'">{{draft.kind}}</t-descriptions-item>
        <t-descriptions-item :label="direction+'地点'"><strong>{{loc.name}}</strong></t-descriptions-item>
        <t-descriptions-item label="经办人">林晓</t-descriptions-item>
        <t-descriptions-item v-if="shipping" label="关联订单">{{draft.order}}</t-descriptions-item>
        <t-descriptions-item label="备注" :span="shipping?2:3">{{draft.note||'—'}}</t-descriptions-item>
      </t-descriptions>
    </section>
    <section class="surface">
      <div class="split row-heading">
        <h3 class="form-section-title">{{direction}}明细 <span class="minor">{{rows.length}} 个规格</span></h3>
        <t-button v-if="!step&&!shipping" theme="primary" variant="outline" @click="picker=true"><template #icon><t-icon name="add"/></template>选择商品</t-button>
      </div>
      <t-alert v-if="shipping" theme="info" message="按订单发货，实物库存和对应锁定数量同步减少，可售数量不变。"/>
      <t-alert v-else-if="!incoming" theme="info" message="普通出库只能使用该地点的可售库存。已锁定的货请从对应订单发货。"/>
      <div class="order-lines">
        <t-table row-key="sku" :columns="columns" :data="rows.map(r=>({...r,sku:r.p.id}))">
          <template #sku="{row}"><Goods :p="row.p"/></template>
          <template #spec="{row}">{{row.p.spec}}<div class="minor">单位 · {{row.p.unit}}</div></template>
          <template #stock="{row}">{{row.b.stock}}</template>
          <template #locked="{row}">{{shipping?lock?.qty:row.b.locked}}</template>
          <template #free="{row}">{{row.b.free}}</template>
          <template #qty="{row}">
            <strong v-if="step">{{row.qty}} {{row.p.unit}}</strong>
            <div v-else class="line-qty">
              <t-input-number :value="row.line.qty" @change="v=>{row.line.qty=v}" :min="1" :decimal-places="0" :aria-label="row.p.id+direction+'数量'"
                :status="row.error?'error':undefined" :placeholder="'请输入'+direction+'数量'"/>
              <div v-if="row.error" class="line-error" role="alert">{{row.error}}</div>
            </div>
          </template>
          <template #after="{row}"><strong>{{row.error?'—':row.stock}}</strong></template>
          <template #result="{row}"><strong class="available">{{row.error?'—':row.free}}</strong></template>
          <template #op="{row}"><t-link theme="danger" @click="draft.lines=draft.lines.filter(l=>l.sku!==row.sku)">移除</t-link></template>
          <template #empty>
            <div class="empty-lines">
              <t-icon name="file" size="30px"/>
              <span>{{shipping?'请选择锁定订单，自动带出发货规格':'还没有'+direction+'商品'}}</span>
              <t-link v-if="!shipping" theme="primary" @click="picker=true">添加商品规格</t-link>
            </div>
          </template>
        </t-table>
      </div>
      <div v-if="rows.length" class="total">
        <span>{{loc.name}} · 共 {{rows.length}} 个规格</span>
        <span v-if="!issue">本次{{direction}} <strong>{{changes}}</strong></span>
        <span v-else class="line-error">请核对明细中的数量</span>
      </div>
    </section>
    <div class="surface editor-footer">
      <t-button v-if="!step" theme="primary" :disabled="!!issue" @click="go(1)">下一步</t-button>
      <t-button v-else theme="primary" :disabled="!!issue" @click="submit">确认{{direction}}</t-button>
      <t-button theme="default" @click="back">{{step?'上一步':'取消'}}</t-button>
      <span class="secondary">{{step?'确认后将同步更新模拟库存、出入库单和流水。':'核对明细并确认后，库存才会变动。'}}</span>
    </div>
  </template>
  <section v-else class="surface posted">
    <div class="post-heading">
      <t-icon name="check-circle-filled" size="42px" class="success"/>
      <div><h2>{{direction}}成功</h2><p class="secondary">{{saved.id}}　{{saved.time}}　经办人 林晓</p></div>
    </div>
    <div class="split row-heading">
      <h2>{{loc.name}} · {{saved.kind}}</h2>
      <span class="secondary">{{saved.lines.length}} 个规格{{saved.order?'　关联订单 '+saved.order:''}}</span>
    </div>
    <PostedLines :doc="saved"/>
    <div class="sheet-buttons post-actions">
      <t-button theme="primary" @click="emit('result','stock',saved)">查看商品库存</t-button>
      <t-button theme="primary" variant="outline" @click="emit('result','flow',saved)">查看本单流水</t-button>
      <t-button theme="default" variant="outline" @click="emit('result','documents',saved)">查看单据</t-button>
      <t-link theme="primary" @click="emit('again',direction,draft.site)">继续{{direction}}</t-link>
    </div>
  </section>
  <Picker v-if="picker" :draft="draft" @cancel="picker=false" @add="add"/>
  <t-dialog v-model:visible="discard" header="放弃本次填写？" body="退出后将清空当前单据，库存不会变化。" confirm-btn="放弃填写" cancel-btn="继续填写" @confirm="emit('back')"/>
 </section>
</template>
