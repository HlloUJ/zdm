<script setup lang="ts">
import {computed} from 'vue'
import {occupied, type Sku, type Change, summary} from './model'
const props=defineProps<{p:Sku; latest?:Change; dismiss:()=>void; showHistory:()=>void}>()
const sites=computed(()=>props.p.warehouses.map(warehouse=>{
  const rows=occupied(props.p).filter(b=>b.warehouse===warehouse)
  return {warehouse,rows,stock:rows.reduce((sum,b)=>sum+b.quantity,0)}
}).filter(s=>s.stock))
</script>
<template>
  <div class="stock-breakdown" :data-stock="p.id">
    <div v-if="latest" role="status" class="stock-update">
      <span class="receipt-icon"><t-icon name="check-circle-filled"/></span>
      <span>{{summary(p,latest)}}</span>
      <t-button theme="default" variant="text" size="small" shape="square" aria-label="收起变动提示" @click="dismiss"><t-icon name="close"/></t-button>
    </div>
    <div class="stock-layout">
      <div class="bin-distribution" v-if="sites.length">
        <div class="bin-grid bin-header">
          <span>存放仓库</span><span>货主</span><span>货主库存</span><span>本仓合计</span>
        </div>
        <div class="bin-grid bin-site" v-for="site in sites" :key="site.warehouse">
          <span class="place"><t-icon name="building"/>{{site.warehouse}}</span>
          <div class="owner-rows">
            <div v-for="b in site.rows" :key="b.owner" class="owner-row">
              <span>{{b.owner}}</span>
              <span>{{b.quantity}} {{p.unit}}</span>
            </div>
          </div>
          <strong>{{site.stock}} {{p.unit}}</strong>
        </div>
      </div>
      <div v-else class="no-stock">暂无库存。在商品行点「入库」，选择货主和存放仓库。</div>
      <t-link theme="primary" href="#" @click.prevent="showHistory">变动记录</t-link>
    </div>
  </div>
</template>
