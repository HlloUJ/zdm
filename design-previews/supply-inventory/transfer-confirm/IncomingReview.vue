<script setup lang="ts">
import { ArrowRightIcon } from 'tdesign-icons-vue-next'
import Product from '../simple/Product.vue'
import SiteComposition from '../simple/SiteComposition.vue'
import { useAllocation } from '../list-transfer-multi/draft'

const b=useAllocation()
// A new review is mounted after each edit. Each destination has one batch balance,
// while a source's breakdown and quantity cover only its route to that destination.
const groups=b.incoming.map(dest=>{
  const sources=b.out.flatMap(source=>{
    const parts=dest.rows.filter(row=>row.d.from===source.name)
    if(!parts.length) return []
    return [{name:source.name,parts,quantity:parts.reduce((sum,r)=>sum+r.n,0)}]
  })
  const outbound=b.out.find(source=>source.name===dest.name)
  const before=b.before(dest.name)
  return {dest,sources,before,afterIn:before+dest.amount,sent:outbound?b.atSource(outbound):0,after:b.after(dest.name)}
})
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
    <div class="alloc-review-scroll" role="region" aria-label="按调入地点汇总的调拨明细" tabindex="0">
      <table class="alloc-table incoming-review" aria-label="调拨明细">
        <colgroup><col><col><col><col><col><col></colgroup>
        <thead>
          <tr>
            <th scope="col">调入地点</th>
            <th scope="col" class="received">实际入库</th>
            <th scope="col">调出地点</th>
            <th scope="col">购买状态 / 供货方</th>
            <th scope="col" class="num">调出数量</th>
            <th scope="col" class="balance">调入地库存变化</th>
          </tr>
        </thead>
        <tbody v-for="{dest,sources,before,afterIn,sent,after} in groups" :key="dest.name" :data-receiver="dest.name">
          <tr v-for="(source,i) in sources" :key="source.name" :data-source="source.name">
            <th v-if="i===0" scope="rowgroup" :rowspan="sources.length">
              <div class="alloc-review-source">
                <div>{{dest.name}}</div>
                <div class="alloc-sub alloc-review-address" :title="dest.address">{{dest.address}}</div>
              </div>
            </th>
            <td v-if="i===0" :rowspan="sources.length" class="received">
              <strong class="alloc-review-source alloc-blue">+{{dest.amount}}</strong>
            </td>
            <td>{{source.name}}</td>
            <td>
              <SiteComposition v-for="part in source.parts" :key="part.l.key" class="purchase-part" :position="part.l">
                <template #quantity>
                  <span v-if="source.parts.length>1" class="part-amount">{{part.n}}</span>
                </template>
              </SiteComposition>
            </td>
            <td class="num route-amount">{{source.quantity}}</td>
            <td v-if="i===0" :rowspan="sources.length" class="balance">
              <div class="alloc-review-source stock-flow">
                <span>原库存<b>{{before}}</b></span>
                <span>调入<b>+{{dest.amount}}</b></span>
                <ArrowRightIcon aria-hidden="true"/>
                <template v-if="sent">
                  <span>调入后<b>{{afterIn}}</b></span>
                  <span>调出<b>−{{sent}}</b></span>
                  <ArrowRightIcon aria-hidden="true"/>
                </template>
                <span>最终库存<b data-after>{{after}}</b></span>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.incoming-review col:nth-child(1) { width:28.5% }
.incoming-review col:nth-child(2) { width:9.5% }
.incoming-review col:nth-child(3) { width:12.5% }
.incoming-review col:nth-child(4) { width:16.5% }
.incoming-review col:nth-child(5) { width:8% }
.incoming-review col:nth-child(6) { width:25% }
.incoming-review .received { text-align:center }
.incoming-review thead .received { color:var(--brand); font:var(--td-font-mark-medium) }
.received strong { display:block; font:var(--td-font-title-medium); font-weight:600 }
.incoming-review tbody td { padding-block:12px }
.incoming-review .route-amount { font:var(--td-font-mark-medium) }
.part-amount { margin-left:6px; vertical-align:middle; font:var(--td-font-mark-medium) }
.purchase-part + .purchase-part { margin-top:6px }
.incoming-review .balance { text-align:center; border-left:1px solid var(--td-component-stroke) }
.stock-flow {
  display:flex; align-items:flex-end; justify-content:space-between; gap:4px; padding-inline:6px;
  color:var(--muted); font:var(--td-font-body-small); white-space:nowrap
}
.stock-flow span { flex-basis:3em; overflow-wrap:anywhere }
.stock-flow b { display:block; margin-top:4px; color:var(--ink); font:var(--td-font-body-medium); white-space:normal }
.stock-flow [data-after] { font:var(--td-font-mark-medium) }
.stock-flow svg { flex:none; font-size:14px; margin-bottom:4px }
@media(max-width:1200px) {
  .incoming-review :is(th,td) { padding-inline:8px }
  .incoming-review col:nth-child(1) { width:21% }
  .incoming-review col:nth-child(2) { width:10% }
  .incoming-review col:nth-child(3) { width:14% }
  .incoming-review col:nth-child(5) { width:9.5% }
  .incoming-review col:nth-child(6) { width:29% }
}
@media(max-width:900px), (max-height:680px) {
  .stock-flow { padding-inline:0; gap:2px }
  .incoming-review tbody td { padding-block:8px }
  .purchase-part + .purchase-part { margin-top:4px }
}
</style>
