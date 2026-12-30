<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { items, matches, total, type Product } from './model'
import Goods from '../Goods.vue'
import StockSummary from '../StockSummary.vue'
const props=defineProps<{initial:Product}>()
const emit=defineEmits(['open'])
const query=ref(''), sku=ref(props.initial.id), demand=ref(12), quantities=ref<number[]>([])
const product=computed(()=>items.find(p=>p.id===sku.value)!)
const results=computed(()=>items.filter(p=>matches(p,query.value)))
const used=computed(()=>total(quantities.value.map(n=>Number(n)||0)))
const remaining=computed(()=>Math.max(0,(demand.value||0)-used.value))
const valid=computed(()=>Number.isInteger(demand.value)&&demand.value>0)
const participating=computed(()=>quantities.value.filter(v=>v>0).length)
function allocate(){
  let left=valid.value?demand.value:0
  const allocation=product.value.bins.map(()=>0)
  for(const bin of [...product.value.bins].sort((a,b)=>b.free-a.free)){
    allocation[bin.id]=Math.min(left,bin.free)
    left-=allocation[bin.id]
  }
  quantities.value=allocation
}
watch([product,demand],allocate,{immediate:true})
function adjust(i:number,n:number|string){
 const current=quantities.value[i]
 quantities.value[i]=Math.max(0,Math.min(Math.floor(Number(n)||0),product.value.bins[i].free,demand.value-used.value+current))
}
const cols=[{colKey:'name',title:'存放地点',minWidth:134},{colKey:'stock',title:'库存',align:'right',width:71},
  {colKey:'locked',title:'锁定',align:'right',width:71},{colKey:'free',title:'可售',align:'right',width:76},
  {colKey:'portion',title:'试配数量',align:'center',width:168},{colKey:'left',title:'试配后剩余',align:'right',width:114}]
</script>
<template>
  <div class="trial-grid">
    <aside class="surface finder">
      <t-input v-model="query" clearable placeholder="请输入商品名称、规格或规格编号"><template #prefix-icon><t-icon name="search"/></template></t-input>
      <div class="finder-caption split"><span>销售规格（{{results.length}}）</span><span>可售</span></div>
      <div class="choices">
        <div v-for="p in results" :key="p.id" class="pick" :class="{picked:sku===p.id}">
          <Goods :p="p" compact/><div class="pick-qty"><strong>{{p.free}} {{p.unit}}</strong>
            <span v-if="sku===p.id" class="minor">已选</span><t-link v-else theme="primary" @click="sku=p.id">选择</t-link>
          </div>
        </div>
        <t-empty v-if="!results.length" description="未找到该规格，请更换关键词"/>
      </div>
    </aside>
    <article class="surface calculator">
      <div class="split"><Goods large :p="product"/>
        <t-space direction="vertical" align="end">
          <t-tag variant="light" :theme="product.oversell?'primary':'default'">{{product.oversell?'允许超卖':'不允许超卖'}}</t-tag>
          <t-link theme="primary" @click="emit('open',product,'lock')">锁定明细</t-link>
        </t-space>
      </div>
      <StockSummary :p="product"/>
      <div class="split trial-control">
        <label>需求数量 <t-input-number v-model="demand" :min="1" :max="9999" :decimal-places="0" aria-label="需求数量" /> {{product.unit}}</label>
        <t-link theme="primary" @click="allocate">按可售数量从多到少试配</t-link>
      </div>
      <div class="trial-result" aria-live="polite">
        <div class="split"><h2 v-if="!valid">请输入需求数量</h2>
          <h2 v-else-if="remaining===0"><t-icon name="check-circle-filled" class="success"/> {{participating}} 处可配齐 {{used}} {{product.unit}}</h2>
          <h2 v-else class="attention">可配 {{used}} {{product.unit}}，还差 {{remaining}} {{product.unit}}</h2>
          <span class="secondary">仅试算，不锁定库存</span>
        </div>
        <div v-if="valid" class="segments" aria-hidden="true">
          <span v-for="s in product.bins" :key="s.id" :class="'tone-'+s.id" :style="{width:100*quantities[s.id]/demand+'%'}"></span>
          <span v-if="remaining" class="gap-tone" :style="{width:100*remaining/demand+'%'}"></span>
        </div>
      </div>
      <t-table :data="product.bins" :columns="cols" row-key="id">
        <template #name="{row}"><i class="swatch" :class="'tone-'+row.id"></i>{{row.name}}</template>
        <template #free="{row}"><strong :class="{available:row.free}">{{row.free}}</strong></template>
        <template #portion="{row}"><t-input-number :value="quantities[row.id]" :decimal-places="0" :min="0"
          :max="Math.min(row.free,quantities[row.id]+remaining)" :disabled="!valid||!row.free" :aria-label="row.name+'试配数量'"
          @change="adjust(row.id,$event)"/></template>
        <template #left="{row}">{{row.free-quantities[row.id]}}</template>
      </t-table>
      <p v-if="product.oversell && product.free<demand" class="secondary trial-note">允许超卖，未配齐部分仍需另行找货。</p>
    </article>
  </div>
</template>
