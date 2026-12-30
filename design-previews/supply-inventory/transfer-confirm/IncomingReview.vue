<script setup lang="ts">
import Product from '../simple/Product.vue'
import { useAllocation } from '../list-transfer-multi/draft'
import StorageName from '../list-transfer-multi/StorageName.vue'

const b=useAllocation()
// A destination may receive from several sources. Sum only this source's
// purchase lines in each row, keeping its outbound total once per group.
const groups=b.out.map(source=>({
  source, total:b.atSource(source),
  receivers:b.incoming.flatMap(dest=>{
    const amount=dest.rows.reduce((sum,{d,n})=>d.from===source.name ? sum+n : sum,0)
    return amount ? [{name:dest.name,storage:dest.storage,amount}] : []
  }),
}))
</script>

<template>
  <section class="direct alloc-review" data-review>
    <div class="alloc-review-summary">
      <Product :p="b.product" details/>
      <div class="sums">
        <span>调出 <b>{{b.out.length}}</b> 处</span>
        <span>调入 <b>{{b.incoming.length}}</b> 处</span>
        <span>合计调拨 <strong>{{b.total}}</strong></span>
      </div>
    </div>
    <div class="alloc-review-scroll" role="region" aria-label="按调出地点汇总的调拨明细" tabindex="0">
      <table class="alloc-table incoming-review" aria-label="调拨明细">
        <colgroup><col><col><col><col></colgroup>
        <thead>
          <tr>
            <th scope="col">调出地点</th>
            <th scope="col" class="num source-amount">调出数量</th>
            <th scope="col" class="receiver">调入地点</th>
            <th scope="col" class="num">调入数量</th>
          </tr>
        </thead>
        <tbody v-for="{source,total,receivers} in groups" :key="source.name" :data-source="source.name">
          <tr v-for="(dest,i) in receivers" :key="dest.name" :data-receiver="dest.name">
            <th v-if="i===0" scope="rowgroup" :rowspan="receivers.length">
              <div class="alloc-review-source"><StorageName :storage="source.storage"/></div>
            </th>
            <td v-if="i===0" class="num source-amount" :rowspan="receivers.length">
              <div class="alloc-review-source">{{total}}</div>
            </td>
            <td class="receiver"><StorageName :storage="dest.storage"/></td>
            <td class="num route-amount">{{dest.amount}}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.incoming-review col:nth-child(odd) { width:34% }
.incoming-review col:nth-child(even) { width:16% }
.incoming-review tbody td { padding-block:12px }
.incoming-review .source-amount { padding-right:24px; border-right:1px solid var(--td-component-stroke) }
.incoming-review .receiver { padding-left:24px }
.incoming-review tbody .num { font:var(--td-font-mark-medium) }
.incoming-review td.source-amount { color:var(--brand) }
@media(max-width:820px) {
  .incoming-review col:nth-child(odd) { width:32% }
  .incoming-review col:nth-child(even) { width:18% }
  .incoming-review .source-amount { padding-right:12px }
  .incoming-review .receiver { padding-left:12px }
}
@media(max-height:680px) {
  .incoming-review tbody td { padding-block:8px }
}
</style>
