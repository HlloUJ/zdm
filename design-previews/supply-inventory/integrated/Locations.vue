<script setup lang="ts">
import {computed,ref} from 'vue'
import {items,sites,matches,metrics} from './model'
import Goods from '../Goods.vue'
import { AdminListToolbar } from '@/components/foundation'
const emit=defineEmits(['open','ticket'])
const selected=defineModel<number>({default:0})
const q=ref(''),show=ref('all')
const data=computed(()=>sites.map(s=>{
 const products=items.map(p=>({...p.bins[s.id],p,sku:p.id})).filter(b=>b.stock>0)
 return {...s,products, count:products.length,occupied:products.filter(b=>b.locked>0).length,
   held:products.filter(b=>!b.free).length, usable:products.filter(b=>b.free>0).length}
}))
const site=computed(()=>data.value[selected.value])
const visible=computed(()=>site.value.products.filter(b=>matches(b.p,q.value)&&(show.value==='all'||(show.value==='locked'?b.locked:b.free))))
const columns=[{colKey:'item',title:'商品 / 销售规格',minWidth:230},
  ...Object.entries(metrics).map(([colKey,title])=>({colKey,title,width:98,align:'right'})),
  {colKey:'unit',title:'单位',width:72,align:'center'},{colKey:'operation',title:'操作',width:176}]
</script>
<template>
  <div class="location-layout">
    <aside class="site-list surface">
      <h2>存放地点 <span class="minor">{{data.length}} 处</span></h2>
      <template v-for="(part,n) in ['仓库','门店']" :key="part">
        <div class="minor list-section">{{n?'门店':'仓库'}}</div>
        <button v-for="s in data.filter(v=>v.kind===part)" :key="s.id" class="site-choice" type="button" :aria-pressed="s.id===selected"
          @click="selected=s.id;show='all';q=''">
          <t-icon :name="n?'shop':'building'" size="20px"/>
          <span><strong>{{s.name}}</strong><span class="minor">{{s.count}} 个有货规格</span></span>
          <t-icon name="chevron-right"/>
        </button>
      </template>
    </aside>
    <section class="stock-panel surface">
      <div class="split">
        <div><h2>{{site.name}}</h2><p class="secondary site-info"><t-icon name="location"/> {{site.region}}　负责人 {{site.owner}}</p></div>
        <t-tag variant="light">{{site.kind}}</t-tag>
      </div>
      <dl class="location-stats">
        <div v-for="[t,n] in [['有货规格',site.count],['可售规格',site.usable],['含锁定的规格',site.occupied],['全部锁定',site.held]]" :key="t">
          <dt>{{t}}</dt><dd :class="{attention:t==='全部锁定' && n>0}">{{n}} <small>个</small></dd>
        </div>
      </dl>
      <AdminListToolbar :has-actions="true" :has-auxiliary="true">
        <t-radio-group v-model="show" variant="outline">
          <t-radio-button value="all">全部有货</t-radio-button>
          <t-radio-button value="free">可售</t-radio-button>
          <t-radio-button value="locked">有锁定</t-radio-button>
        </t-radio-group>
        <template #auxiliary><t-input v-model="q" clearable placeholder="请输入商品名称、规格或规格编号" style="width:268px"><template #prefix-icon><t-icon name="search"/></template></t-input></template>
      </AdminListToolbar>
      <t-table :columns="columns" :data="visible" row-key="sku" hover class="siteledger" size="small">
        <template #item="{row}"><Goods :p="row.p" compact/></template>
        <template #unit="{row}">{{row.p.unit}}</template>
        <template #free="{row}"><strong :class="{available:row.free}">{{row.free}}</strong></template>
        <template #operation="{row}">
          <t-space><t-link theme="primary" @click="emit('open',row.p,'balance',site.id)">详情</t-link>
          <t-link theme="primary" @click="emit('ticket','入库',row.p,site.id)">入库</t-link>
          <t-link theme="primary" @click="emit('ticket','出库',row.p,site.id)">出库</t-link></t-space>
        </template>
        <template #empty><t-empty description="该地点没有匹配的有货规格"/></template>
      </t-table>
    </section>
  </div>
</template>
