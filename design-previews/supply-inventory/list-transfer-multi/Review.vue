<script setup lang="ts">
import { ArrowRightIcon } from 'tdesign-icons-vue-next'
import Product from '../simple/Product.vue'
import SiteComposition from '../simple/SiteComposition.vue'
import { useAllocation } from './draft'

const b=useAllocation()
const groups=b.out.map(source=>({
  name:source.name,
  amount:b.atSource(source),
  availableBefore:source.available,
  // Locked stock stays at the source even if this batch also sends goods back to it.
  availableAfter:b.after(source.name)-source.locked,
  rows:b.incoming.flatMap(dest=>dest.rows
    .filter(row=>row.d.from===source.name)
    .map(row=>({...row,dest}))),
}))
type Group=typeof groups[number]

function destinationSpan(rows:Group['rows'], index:number) {
  let end=index+1
  while(end<rows.length && rows[end].d===rows[index].d) end++
  return end-index
}
</script>

<template>
  <section class="direct alloc-review" data-review>
    <div class="alloc-review-summary">
      <Product :p="b.product" details/>
      <div class="sums">
        <span>调出 <b>{{b.out.length}}</b> 处</span>
        <span>调入 <b>{{b.incoming.length}}</b> 处</span>
        <span>合计调拨 <strong>{{b.total}}</strong> {{b.unit}}</span>
      </div>
    </div>
    <div class="alloc-review-scroll" role="region" aria-label="调拨明细" tabindex="0">
      <table class="alloc-table" aria-label="调拨明细">
        <colgroup><col><col><col><col><col></colgroup>
        <thead>
          <tr>
            <th scope="col">调出地点</th>
            <th scope="col">调入地点</th>
            <th scope="col">购买状态 / 供货方</th>
            <th scope="col" class="num">调拨数量</th>
            <th scope="col" class="num">调入地库存变化</th>
          </tr>
        </thead>
        <tbody v-for="source in groups" :key="source.name" :data-check="source.name">
          <tr v-for="(row,i) in source.rows" :key="row.d.id+'-'+row.l.key" data-leg>
            <th v-if="i===0" scope="rowgroup" :rowspan="source.rows.length">
              <div class="alloc-review-source">
                <div class="alloc-review-origin">
                  <span>{{source.name}}</span>
                  <span class="alloc-blue">-{{source.amount}} {{b.unit}}</span>
                </div>
                <div class="alloc-sub alloc-review-balance">
                  可调拨 {{source.availableBefore}} <ArrowRightIcon aria-label="变为"/> {{source.availableAfter}}
                </div>
              </div>
            </th>
            <td v-if="row.d!==source.rows[i-1]?.d" :rowspan="destinationSpan(source.rows,i)" :data-receiver="row.dest.name">
              {{row.dest.name}}
              <div class="alloc-sub alloc-review-address" :title="row.dest.address">{{row.dest.address}}</div>
            </td>
            <td><SiteComposition :position="row.l"/></td>
            <td class="num">{{row.n}}</td>
            <td v-if="row.d!==source.rows[i-1]?.d" :rowspan="destinationSpan(source.rows,i)" class="num">
              <div class="alloc-review-change">
                <span>{{b.before(row.dest.name)}}</span><ArrowRightIcon aria-label="变为"/>
                <b data-after>{{b.after(row.dest.name)}}</b>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
