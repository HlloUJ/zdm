<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { Pagination as TPagination } from 'tdesign-vue-next'
import { ArrowRightIcon } from 'tdesign-icons-vue-next'
import Product from '../simple/Product.vue'
import SiteComposition from '../simple/SiteComposition.vue'
import { useAllocation } from './draft'

const b=useAllocation()
const groups=b.out.map(source=>({
  name:source.name,
  amount:b.atSource(source),
  rows:b.incoming.flatMap(dest=>dest.rows
    .filter(row=>row.d.from===source.name)
    .map(row=>({...row,dest}))),
}))
type Group=typeof groups[number]
const table=ref<HTMLTableElement>()
const pages=shallowRef<Group[][]>([groups])
const page=ref(1)

function destinationSpan(rows:Group['rows'], index:number) {
  let end=index+1
  while(end<rows.length && rows[end].d===rows[index].d) end++
  return end-index
}

// Keep a source together whenever it fits. For larger sources, prefer page
// breaks between destinations, even when a destination has two purchase states.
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

  // Small pagination is 24px tall. Count its actual gap plus border rounding.
  const budget=Math.max(1,room-(window.innerHeight<=680 ? 36 : 40))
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
    const heights=Array.from(block.rows,tr=>tr.offsetHeight)
    let start=0, partHeight=0
    function flush(end:number) {
      if (end>start) append({...group,rows:group.rows.slice(start,end)},partHeight)
      start=end
      partHeight=0
    }
    for(let i=0;i<group.rows.length;) {
      const span=destinationSpan(group.rows,i)
      const size=heights.slice(i,i+span).reduce((n,h)=>n+h,0)
      if (partHeight+size>budget) flush(i)
      if (size>budget) {
        partHeight=heights[i]
        flush(++i)
      } else {
        partHeight+=size
        i+=span
      }
    }
    flush(group.rows.length)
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
          <th scope="col">调出地点</th>
          <th scope="col">调入地点</th>
          <th scope="col">购买状态 / 供货方</th>
          <th scope="col" class="num">调拨数量</th>
          <th scope="col" class="num">调入地库存变化</th>
        </tr>
      </thead>
      <tbody v-for="source in pages[page-1]" :key="source.name" :data-check="source.name">
        <tr v-for="(row,i) in source.rows" :key="row.d.id+'-'+row.l.key" data-leg>
          <th v-if="i===0" scope="rowgroup" :rowspan="source.rows.length">
            <div class="alloc-review-origin">
              <span>{{source.name}}</span>
              <span class="alloc-blue">-{{source.amount}} {{b.unit}}</span>
            </div>
            <div class="alloc-sub alloc-review-balance">
              库存 {{b.before(source.name)}} <ArrowRightIcon aria-label="变为"/> {{b.after(source.name)}} {{b.unit}}
            </div>
          </th>
          <td v-if="row.d!==source.rows[i-1]?.d" :rowspan="destinationSpan(source.rows,i)" :data-receiver="row.dest.name">
            {{row.dest.name}}
            <div class="alloc-sub alloc-review-address" :title="row.dest.address">{{row.dest.address}}</div>
          </td>
          <td><SiteComposition :position="row.l"/></td>
          <td class="num">{{row.n}} {{b.unit}}</td>
          <td v-if="row.d!==source.rows[i-1]?.d" :rowspan="destinationSpan(source.rows,i)" class="num">
            <div class="alloc-review-change">
              <span>{{b.before(row.dest.name)}}</span><ArrowRightIcon aria-label="变为"/>
              <b data-after>{{b.after(row.dest.name)}}</b><span>{{b.unit}}</span>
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
