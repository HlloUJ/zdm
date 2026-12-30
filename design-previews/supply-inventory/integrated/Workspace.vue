<script setup lang="ts">
import { computed, ref, shallowRef, nextTick } from 'vue'
import { AdminListToolbar } from '@/components/foundation'
import AdminTopNav from './AdminTopNav.vue'
import AdminSideMenu from './AdminSideMenu.vue'
import {items,newDraft,sites,type Product,type Draft,type Sheet,type Hold,type Direction} from './model'
import Ledger from './Ledger.vue'
import Locations from './Locations.vue'
import Trial from './Trial.vue'
import Trace from './Trace.vue'
import Detail from './Detail.vue'
import Documents from './Documents.vue'
import MovementEditor from './MovementEditor.vue'
const active=ref('stock'), view=ref('sku'),site=ref(0), help=ref(false),resetting=ref(false)
const editor=shallowRef<Draft|null>(null),trialProduct=shallowRef<Product|null>(null)
const details=shallowRef<{p:Product;mode:string;site?:number}|null>(null)
const docId=ref(''), last=shallowRef<Sheet|null>(null)
const locationId=computed(()=>active.value==='stock'&&view.value==='site'?site.value:undefined)
let returnY=0
function top(){window.scrollTo({top:0,behavior:'instant'})}
function select(tab:string,id=''){
  details.value=null;trialProduct.value=null;editor.value=null
  active.value=tab;docId.value=id;last.value=null;top()
}
function open(p:Product,mode:string,site?:number){details.value={p,mode,site}}
function start(direction:Direction,p?:Product,location?:number,hold?:Hold){
  if(!editor.value&&!trialProduct.value)returnY=window.scrollY
  details.value=null;editor.value=newDraft(direction,p,location,hold);top()
}
function ship(hold:Hold){start('出库',hold.p,hold.site,hold)}
function tryOut(p:Product=items[0]){
  if(!trialProduct.value)returnY=window.scrollY
  details.value=null;trialProduct.value=p;top()
}
async function again(direction:Direction,place:number){
  editor.value=null
  await nextTick()
  start(direction,undefined,place)
}
async function back(){
  if(editor.value)editor.value=null
  else trialProduct.value=null
  await nextTick()
  window.scrollTo({top:trialProduct.value?0:returnY,behavior:'instant'})
}
function result(tab:string,doc:Sheet){
  select(tab,tab==='stock'?'':doc.id)
  if(tab==='stock'){view.value='sku';last.value=doc}
}
function reset(){window.location.reload()}
</script>
<template>
 <div class="admin-layout">
  <AdminTopNav inert/>
  <div class="admin-shell">
   <AdminSideMenu inert/>
   <main class="page zdm-admin-responsive-page inventory full-inventory">
    <MovementEditor v-if="editor" :initial="editor" @result="result" @back="back" @again="again"/>
    <template v-else>
     <div v-if="trialProduct" class="surface split trial-header">
       <div class="sheet-buttons">
         <t-button theme="default" shape="square" variant="text" aria-label="返回库存" @click="back"><t-icon name="arrow-left" size="20px"/></t-button>
         <h2>配货试算</h2>
       </div>
       <t-link theme="primary" @click="back">返回库存</t-link>
     </div>
     <Trial v-if="trialProduct" :initial="trialProduct" :key="trialProduct.id" @open="open"/>
    </template>
    <div v-show="!trialProduct&&!editor" class="inventory-home">
      <div class="surface inventory-nav">
        <t-tabs :value="active" @change="select(String($event))">
          <t-tab-panel value="stock" label="商品库存"/>
          <t-tab-panel value="documents" label="出入库单"/>
          <t-tab-panel value="lock" label="锁定明细"/>
          <t-tab-panel value="flow" label="库存流水"/>
        </t-tabs>
        <div class="demo-commands">
          <t-tag variant="light">模拟数据</t-tag>
          <t-link theme="primary" @click="help=true"><template #prefix-icon><t-icon name="help-circle"/></template>体验指引</t-link>
          <t-link theme="default" @click="resetting=true"><template #prefix-icon><t-icon name="refresh"/></template>重置体验</t-link>
        </div>
      </div>
      <section class="surface command-strip" v-if="active==='stock'||active==='documents'">
        <AdminListToolbar :has-actions="true" :has-auxiliary="true">
          <template v-if="active==='stock'">
            <t-radio-group v-model="view" variant="outline" aria-label="库存视角" @change="last=null">
              <t-radio-button value="sku">按规格</t-radio-button>
              <t-radio-button value="matrix">跨仓对比</t-radio-button>
              <t-radio-button value="site">按地点</t-radio-button>
            </t-radio-group>
          </template>
          <template v-else><span class="secondary">选择单据可查看本次变动前后的数量</span></template>
          <template #auxiliary>
            <t-button v-if="active==='stock'" theme="default" variant="outline" @click="tryOut()"><template #icon><t-icon name="calculator"/></template>配货试算</t-button>
            <t-button theme="primary" @click="start('入库',undefined,locationId)"><template #icon><t-icon name="download"/></template>入库</t-button>
            <t-button theme="primary" variant="outline" @click="start('出库',undefined,locationId)"><template #icon><t-icon name="upload"/></template>出库</t-button>
          </template>
        </AdminListToolbar>
      </section>
      <template v-if="active==='stock'">
        <div v-if="last" class="posted-note">
          <t-alert theme="success" :message="sites[last.site].name+' · '+last.kind+'已完成，相关规格已置顶。'">
           <template #operation><t-space><t-link theme="primary" @click="select('documents',last.id)">查看单据</t-link><t-link theme="default" @click="last=null">取消置顶</t-link></t-space></template>
          </t-alert>
        </div>
        <Locations v-if="view==='site'" v-model="site" @open="open" @ticket="start"/>
        <Ledger v-else :key="last?.id||'normal'" :result-ids="last?.lines.map(l=>l.p.id)" :matrix="view==='matrix'" @open="open" @ticket="start" @trial="tryOut"/>
      </template>
      <Documents v-else-if="active==='documents'" :initial="docId" @flow="id=>select('flow',id)" @open="open"/>
      <Trace v-else :key="active+docId" :mode="active" :initial="docId" @open="open" @ship="ship" @doc="id=>select('documents',id)"/>
    </div>
   </main>
  </div>
 </div>
 <Detail v-if="details" v-bind="details" @close="details=null" @ticket="start" @trial="tryOut" @ship="ship"/>
 <t-dialog v-model:visible="resetting" header="重置体验？" body="清除本页新建的模拟单据和流水，恢复初始库存与锁定数量。" confirm-btn="重置体验" cancel-btn="取消" @confirm="reset"/>
 <t-drawer v-if="help" visible :close-btn="true" @close="help=false" header="库存管理体验指引" :footer="false" size="min(480px, 100%)">
   <t-space direction="vertical" size="large">
     <t-alert theme="info" message="这里只使用模拟数据，刷新或重置后可重新体验。"/>
     <t-card title="1　给中心仓入库 5 张餐桌" :shadow="false">
       从第一行进入入库，选择南安中心仓，将数量改成 5。下一步核对后确认，库存从 10 变为 15，可售从 8 变为 13。
       <template #footer><t-link theme="primary" @click="help=false;start('入库',items[0],0)">体验入库</t-link></template>
     </t-card>
     <t-card title="2　给同一规格出库 3 张" :shadow="false">
       选择同一地点和规格，填写 3。普通出库保留原来的 2 张锁定库存，超过可售数量会提示。
       <template #footer><t-link theme="primary" @click="help=false;start('出库',items[0],0)">体验普通出库</t-link></template>
     </t-card>
     <t-card title="3　从锁定明细发货" :shadow="false">
       找到南安中心仓锁定 2 张的订单，点发货出库。发货时实物与锁定同步减少，可售数量不变。
       <template #footer><t-link theme="primary" @click="help=false;select('lock')">查看锁定明细</t-link></template>
     </t-card>
     <t-card title="4　回查单据与库存流水" :shadow="false">
       出入库单保留操作时的数量变化。进入本单流水查看库存和锁定的增减，再从库存详情核对余量。
       <template #footer><t-link theme="primary" @click="help=false;select('documents')">查看出入库单</t-link></template>
     </t-card>
   </t-space>
 </t-drawer>
</template>
