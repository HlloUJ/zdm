<script setup lang="ts">
import { reactive } from 'vue'
import { ChevronDownIcon, ChevronRightIcon } from 'tdesign-icons-vue-next'
import Product from '../simple/Product.vue'
import SiteComposition from '../simple/SiteComposition.vue'
import { useAllocation } from '../list-transfer-multi/draft'

const b=useAllocation()
const expanded=reactive(new Set<string>())
function toggle(name:string) {
  if (expanded.has(name)) expanded.delete(name)
  else expanded.add(name)
}

// A new review is mounted after each edit. Each destination has one batch balance,
// while a source's breakdown and quantity cover only its route to that destination.
const groups=b.incoming.map(dest=>{
  const sources=b.out.flatMap(source=>{
    const parts=dest.rows.filter(row=>row.d.from===source.name)
    if(!parts.length) return []
    return [{name:source.name,parts,quantity:parts.reduce((sum,r)=>sum+r.n,0)}]
  })
  const outbound=b.out.find(source=>source.name===dest.name)
  return {dest,sources,before:b.before(dest.name),sent:outbound?b.atSource(outbound):0,after:b.after(dest.name)}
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
            <th scope="col">地点</th>
            <th scope="col" class="num">原库存</th>
            <th scope="col" class="num">调入</th>
            <th scope="col" class="num">调出</th>
            <th scope="col" class="num received">实际入库</th>
            <th scope="col" class="num">最终库存</th>
          </tr>
        </thead>
        <tbody v-for="({dest,sources,before,sent,after},index) in groups" :key="dest.name" :data-receiver="dest.name">
          <tr class="stock-summary">
            <th scope="row">
              <button type="button" class="review-site" :aria-expanded="expanded.has(dest.name)"
                :aria-controls="'incoming-routes-'+index" @click="toggle(dest.name)">
                <ChevronDownIcon v-if="expanded.has(dest.name)" aria-hidden="true"/>
                <ChevronRightIcon v-else aria-hidden="true"/>
                {{dest.name}}
              </button>
              <div class="alloc-sub alloc-review-address" :title="dest.address">{{dest.address}}</div>
            </th>
            <td class="num">{{before}}</td>
            <td class="num">+{{dest.amount}}</td>
            <td class="num" :class="{'no-movement':!sent}">{{sent?'−'+sent:'—'}}</td>
            <td class="num received"><strong class="alloc-blue">{{dest.amount}}</strong></td>
            <td class="num"><b data-after>{{after}}</b></td>
          </tr>
          <tr v-show="expanded.has(dest.name)" :id="'incoming-routes-'+index" class="route-breakdown">
            <td colspan="6">
              <div class="route-line alloc-sub">
                <span>调出地点</span><span>购买状态 / 供货方</span><span class="num">调出数量</span>
              </div>
              <div v-for="source in sources" :key="source.name" :data-source="source.name" class="route-line">
                <span>{{source.name}}</span>
                <div>
                  <SiteComposition v-for="part in source.parts" :key="part.l.key" class="purchase-part" :position="part.l">
                    <template #quantity>
                      <span v-if="source.parts.length>1" class="part-amount">{{part.n}}</span>
                    </template>
                  </SiteComposition>
                </div>
                <span class="num route-amount">{{source.quantity}}</span>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.incoming-review col:nth-child(1) { width:39% }
.incoming-review col:nth-child(2) { width:12% }
.incoming-review col:nth-child(3),.incoming-review col:nth-child(4) { width:10.5% }
.incoming-review col:nth-child(5),.incoming-review col:nth-child(6) { width:14% }
.incoming-review thead th:first-child { padding-left:36px }
.incoming-review thead .received { color:var(--brand); font:var(--td-font-mark-medium) }
.incoming-review .num { white-space:nowrap }
.received strong { font:var(--td-font-title-medium); font-weight:600 }
.incoming-review .no-movement { color:var(--td-text-color-placeholder) }
.incoming-review [data-after],.route-amount { color:var(--ink); font:var(--td-font-mark-medium) }
.review-site {
  display:flex; align-items:center; gap:8px; max-width:100%; padding:0; border:0; text-align:left;
  color:inherit; background:transparent; font:inherit; cursor:pointer; overflow-wrap:anywhere
}
.review-site svg { color:var(--muted); flex:none; font-size:16px }
.review-site:hover,.review-site:hover svg { color:var(--brand) }
.review-site:focus-visible { outline:2px solid var(--td-brand-color-focus); outline-offset:2px }
.alloc-review-address { margin-left:24px; text-wrap:wrap }
.incoming-review .route-breakdown td { padding:12px 12px 14px 36px }
.route-line { display:grid; grid-template-columns:35% 1fr 18%; align-items:center; gap:16px }
.route-line + .route-line { margin-top:8px }
.route-line[data-source] + .route-line { border-top:1px dashed var(--td-component-stroke); padding-top:8px }
.part-amount { margin-left:6px; vertical-align:middle; font:var(--td-font-mark-medium) }
.purchase-part + .purchase-part { margin-top:6px }
@media(max-width:900px), (max-height:680px) {
  .incoming-review thead th:first-child { padding-left:32px }
  .incoming-review .route-breakdown td { padding:8px 8px 10px 32px }
  .incoming-review .stock-summary th { padding-block:10px }
}
</style>
