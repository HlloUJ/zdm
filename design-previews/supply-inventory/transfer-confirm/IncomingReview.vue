<script setup lang="ts">
import Product from '../simple/Product.vue'
import { useAllocation } from '../list-transfer-multi/draft'
import StorageName from '../list-transfer-multi/StorageName.vue'

import ShipmentList from '../transfer-options/confirm/ShipmentList.vue'

defineProps<{allocationList?:boolean}>()
const b=useAllocation()
// A destination may receive from several sources. Sum only this source's
// purchase lines in each row, keeping its outbound total once per group.
const groups=b.out.map(source=>({
  name:source.name, storage:source.storage, total:b.atSource(source),
  receivers:b.incoming.flatMap(dest=>{
    const amount=dest.rows.reduce((sum,{d,n})=>d.from===source.name ? sum+n : sum,0)
    return amount ? [{name:dest.name,storage:dest.storage,amount}] : []
  }),
}))
</script>

<template>
  <section class="direct alloc-review" :class="{'transfer-review':allocationList}" data-review>
    <div class="alloc-review-summary">
      <Product :p="b.product" details/>
      <div class="sums">
        <span>调出 <b>{{b.out.length}}</b> 处</span>
        <span>调入 <b>{{b.incoming.length}}</b> 处</span>
        <span>合计调拨 <strong>{{b.total}}</strong></span>
      </div>
    </div>
    <div class="alloc-review-scroll" role="region" aria-label="按调出地点汇总的调拨明细" tabindex="0">
      <ShipmentList v-if="allocationList" :groups="groups"/>
      <table v-else class="alloc-table incoming-review" aria-label="调拨明细">
        <colgroup><col><col><col><col></colgroup>
        <thead>
          <tr>
            <th scope="col">调出地点</th>
            <th scope="col" class="num source-amount">调出数量</th>
            <th scope="col" class="receiver">调入地点</th>
            <th scope="col" class="num">调入数量</th>
          </tr>
        </thead>
        <tbody v-for="{name,storage,total,receivers} in groups" :key="name" :data-source="name">
          <tr v-for="(dest,i) in receivers" :key="dest.name" :data-receiver="dest.name">
            <th v-if="i===0" scope="rowgroup" :rowspan="receivers.length">
              <div class="alloc-review-source"><StorageName :storage="storage"/></div>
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
.incoming-review {
  --arm:clamp(14px, 3.6vw, 28px);
  --inset:16px;
  --link:var(--td-brand-color-3);
}
.incoming-review col:nth-child(1) { width:27% }
.incoming-review col:nth-child(2) { width:24% }
.incoming-review col:nth-child(3) { width:33% }
.incoming-review col:nth-child(4) { width:16% }
.incoming-review :is(th,td) { padding-inline:var(--inset) }
.incoming-review tbody td { padding-block:12px }
.incoming-review tbody th, .incoming-review .route-amount { font:var(--td-font-title-medium) }
.incoming-review td.source-amount { padding-right:0; color:var(--brand); font:var(--td-font-title-large) }
.incoming-review th.source-amount, .incoming-review .source-amount .alloc-review-source {
  padding-right:calc(2 * var(--arm) + var(--inset))
}

/* The split follows the actual height of each destination, including wrapped names. */
.incoming-review tbody:hover { --link:var(--td-brand-color-5) }
/* Single routes scroll as one row so the two halves of the line stay level. */
tr:only-child .alloc-review-source { position:relative; inset:auto }
.incoming-review td.receiver { position:relative }
.source-amount .alloc-review-source::after, td.receiver::before, td.receiver::after {
  position:absolute; width:var(--arm); pointer-events:none
}
.source-amount .alloc-review-source::after {
  content:""; right:var(--arm); top:50%; border-top:1px solid var(--link)
}
td.receiver::before {
  content:""; right:100%; top:-1px; bottom:-1px; border-left:1px solid var(--link)
}
tr:first-child td.receiver::before {
  top:50%; border-top:1px solid var(--link); border-top-left-radius:var(--td-radius-medium)
}
tr:last-child:not(:only-child) td.receiver::before {
  bottom:calc(50% - 1px); border-bottom:1px solid var(--link); border-bottom-left-radius:var(--td-radius-medium)
}
tr:only-child td.receiver::before { bottom:auto; border-left:none; border-radius:0 }
tr:not(:first-child,:last-child) td.receiver::after {
  content:""; right:100%; top:50%; border-top:1px solid var(--link)
}
@media(max-width:680px) {
  .incoming-review { --arm:12px; --inset:8px }
}
@media(max-height:680px) {
  .incoming-review tbody td { padding-block:8px }
}
</style>
