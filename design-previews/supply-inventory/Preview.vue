<script setup lang="ts">
import {computed,shallowRef,ref,onBeforeUnmount} from 'vue'
import AdminTopNav from './AdminTopNav.vue'
import AdminSideMenu from './AdminSideMenu.vue'
import {cases,items,views,type Product} from './model'
import Ledger from './Ledger.vue'
import Locations from './Locations.vue'
import Trial from './Trial.vue'
import Counts from './Counts.vue'
import Trace from './Trace.vue'
import Detail from './Detail.vue'
import Ticket from './Ticket.vue'

const isClean=new URLSearchParams(location.search).has('clean')
const read=()=>views.find(([n])=>location.hash.slice(1)===n)?.[0]||'01'
const ver=ref(read()), active=ref(ver.value==='05'?'count':'stock'), picked=shallowRef(items[0])
const detail=shallowRef<{p:Product;mode:string;site?:number}|null>(null)
const draft=shallowRef<{p:Product|null;site?:number}|null>(null)
const notice=ref('')
let timer:number
const firstLabel=computed(()=>({'02':'跨仓分布','03':'仓库与门店','04':'配货试算'}[ver.value]||'商品库存'))
function change(){
  ver.value=read()
  active.value=ver.value==='05'?'count':'stock'
  detail.value=draft.value=null
  notice.value=''
  if(ver.value!=='04')picked.value=items[0]
  window.scrollTo(0,0)
}
function switchView(v:string){picked.value=items[0]; location.hash=v;change()}
function open(p:Product,mode:string,site?:number){detail.value={p,mode,site}}
function trial(p:Product){
  detail.value=null; picked.value=p
  if(ver.value==='04')active.value='stock'
  location.hash='04'
}
function ticket(p:Product|null,site?:number){detail.value=null;draft.value={p,site}}
function save(kind:string){
  draft.value=null;notice.value='已模拟新增'+kind+'单，库存未变动'
  window.clearTimeout(timer)
  timer=window.setTimeout(()=>{notice.value=''},3500)
}
window.addEventListener('hashchange',change)
onBeforeUnmount(()=>{window.removeEventListener('hashchange',change);window.clearTimeout(timer)})
</script>
<template>
  <section v-if="!isClean" class="review-bar">
    <div class="review-wrap">
      <strong>库存管理 · 设计预览</strong>
      <t-radio-group :value="ver" variant="default-filled" @change="switchView">
        <t-radio-button v-for="[n,title] of views" :key="n" :value="n">{{n}} {{title}}</t-radio-button>
      </t-radio-group>
      <div class="review-right"><span class="secondary">模拟数据</span><t-link theme="primary" :href="'?clean#'+ver" target="_blank">单独查看 <t-icon name="jump"/></t-link></div>
    </div>
    <p class="review-info">{{views.find(v=>v[0]===ver)?.[2]}}</p>
  </section>
  <div class="admin-layout">
    <AdminTopNav inert/>
    <div class="admin-shell">
      <AdminSideMenu inert/>
      <main class="page zdm-admin-responsive-page inventory" :data-view="ver">
        <div class="shelf-navigation">
          <t-tabs v-model="active">
            <t-tab-panel value="stock" :label="firstLabel"/>
            <t-tab-panel value="lock" label="锁定明细"/>
            <t-tab-panel value="flow" label="库存流水"/>
            <t-tab-panel value="count" :label="'盘点差异（'+cases.length+'）'"/>
          </t-tabs>
          <div v-if="(active==='stock' && ver==='02') || active==='count' || active==='lock' || active==='flow'" class="nav-new">
            <t-button theme="primary" @click="ticket(null)"><template #icon><t-icon name="add"/></template>新增库存单</t-button>
          </div>
        </div>
        <div v-if="notice" class="toast" role="status"><t-alert theme="success" :message="notice"/></div>
        <Counts v-if="active==='count'" @open="open"/>
        <Trace v-else-if="active==='lock'||active==='flow'" :mode="active" @open="open"/>
        <Locations v-else-if="ver==='03'" @open="open" @ticket="ticket"/>
        <Trial v-else-if="ver==='04'" :initial="picked" @open="open"/>
        <Ledger v-else :key="ver" :matrix="ver==='02'" @open="open" @ticket="ticket" @trial="trial"/>
      </main>
    </div>
  </div>
  <Detail v-if="detail" v-bind="detail" @close="detail=null" @ticket="ticket" @trial="trial"/>
  <Ticket v-if="draft" v-bind="draft" @close="draft=null" @save="save"/>
</template>
