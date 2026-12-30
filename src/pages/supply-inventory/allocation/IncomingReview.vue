<script setup lang="ts">
import Product from '../Product.vue'
import { useAllocation } from './draft'
import ShipmentList from './ShipmentList.vue'

const b=useAllocation()
</script>

<template>
  <section class="direct alloc-review transfer-review" data-review>
    <div class="alloc-review-summary">
      <Product :p="b.product" details/>
      <div class="sums">
        <span>调出 <b>{{b.out.length}}</b> 处</span>
        <span>调入 <b>{{b.incoming}}</b> 处</span>
        <span>合计调拨 <strong>{{b.total}}</strong></span>
      </div>
    </div>
    <div class="alloc-review-scroll" role="region" aria-label="按调出地点汇总的调拨明细" tabindex="0">
      <ShipmentList :groups="b.groups"/>
    </div>
  </section>
</template>
