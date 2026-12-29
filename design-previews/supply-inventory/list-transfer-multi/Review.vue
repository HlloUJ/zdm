<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { Pagination as TPagination } from 'tdesign-vue-next'
import { ArrowRightIcon } from 'tdesign-icons-vue-next'
import Product from '../simple/Product.vue'
import SiteComposition from '../simple/SiteComposition.vue'
import { useAllocation } from './draft'

const b=useAllocation()
const groups=b.incoming
type Group=typeof groups[number]
const table=ref<HTMLTableElement>()
const pages=shallowRef<Group[][]>([groups])
const page=ref(1)

function sourceSpan(rows:Group['rows'], index:number) {
  const drop=rows[index].d
  return rows.filter(r=>r.d===drop).length
}

// Measure the actual wrapped rows on open/resize. Keep each destination together
// unless its sources alone exceed a page. Totals always describe the whole draft.
async function paginate() {
  const anchor=pages.value[page.value-1][0].rows[0]
  page.value=1
  pages.value=[groups]
  await nextTick()
  const grid=table.value
  const dialog=grid?.closest<HTMLElement>('.zdm-admin-confirm-dialog')
  if (!grid || !dialog) return
  const bodies=Array.from(grid.tBodies)
  const height=bodies.reduce((sum,body)=>sum+body.offsetHeight,0)
  const fixed=dialog.offsetHeight-height
  // Leave 48px above and below the modal. Only reserve pager space if needed.
  const room=Math.min(420,window.innerHeight-2*48-Math.max(fixed,250))
  if (height<=room) return

  const budget=Math.max(1,room-44)
  const result:Group[][]=[]
  let remaining=0
  function append(group:Group, size:number) {
    if (!result.length || size>remaining) {
      result.push([])
      remaining=budget
    }
    result[result.length-1].push(group)
    remaining-=size
  }
  groups.forEach((group,index)=>{
    const block=bodies[index]
    if (block.offsetHeight<=budget || group.rows.length===1) {
      append(group,block.offsetHeight)
      return
    }
    const rowHeight=Math.max(...Array.from(block.rows,row=>row.offsetHeight))
    const take=Math.max(1,Math.floor(budget/rowHeight))
    for(let start=0;start<group.rows.length;start+=take) {
      append({...group,rows:group.rows.slice(start,start+take)},budget)
    }
  })
  pages.value=result
  page.value=Math.max(1,1+result.findIndex(groups=>groups.some(g=>g.rows.includes(anchor))))
}
onMounted(()=>{
  paginate()
  window.addEventListener('resize',paginate)
})
onUnmounted(()=>window.removeEventListener('resize',paginate))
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
    <table ref="table" class="alloc-table" aria-label="调拨明细">
      <colgroup><col><col><col><col><col></colgroup>
      <thead>
        <tr>
          <th scope="col">调入地点</th>
          <th scope="col">调出地点</th>
          <th scope="col">购买状态 / 供货方</th>
          <th scope="col" class="num">调拨数量</th>
          <th scope="col" class="num">调拨前后库存</th>
        </tr>
      </thead>
      <tbody v-for="dest in pages[page-1]" :key="dest.name" :data-check="dest.name">
        <tr v-for="(row,i) in dest.rows" :key="row.l.key" data-leg>
          <th v-if="i===0" scope="rowgroup" :rowspan="dest.rows.length">
            <div class="alloc-review-target">
              <span>{{dest.name}}</span>
              <span class="alloc-blue">+{{dest.amount}} {{b.unit}}</span>
            </div>
            <div class="alloc-sub alloc-review-address" :title="dest.address">{{dest.address}}</div>
          </th>
          <td v-if="row.d!==dest.rows[i-1]?.d" :rowspan="sourceSpan(dest.rows,i)">{{row.l.warehouse}}</td>
          <td><SiteComposition :position="row.l"/></td>
          <td class="num">{{row.n}} {{b.unit}}</td>
          <td v-if="i===0" :rowspan="dest.rows.length" class="num">
            <div class="alloc-review-change">
              <span>{{b.before(dest.name)}}</span><ArrowRightIcon aria-label="变为"/>
              <b data-after>{{b.after(dest.name)}}</b><span>{{b.unit}}</span>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
    <div v-if="pages.length>1" class="alloc-review-pages">
      <t-pagination v-model:current="page" :total="pages.length" :page-size="1"
        size="small" :show-page-size="false" :total-content="false"/>
    </div>
  </section>
</template>
