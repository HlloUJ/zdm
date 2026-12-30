<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { Tabs as TTabs, TabPanel as TTabPanel } from 'tdesign-vue-next'
import { ArrowRightIcon, ChevronDownIcon, ChevronRightIcon } from 'tdesign-icons-vue-next'
import Product from '../simple/Product.vue'
import SiteComposition from '../simple/SiteComposition.vue'
import { useAllocation } from '../list-transfer-multi/draft'

const b=useAllocation()
// Each review is mounted after entry validation, and recreated when edits are reviewed.
const routes=b.out.map(source=>({
  source, amount:b.atSource(source),
  stops:b.incoming.flatMap(dest=>{
    const parts=dest.rows.filter(r=>r.d.from===source.name)
    return parts.length ? [{dest,parts,amount:b.atTarget(parts[0].d)}] : []
  })
}))
const involved=new Set([...b.incoming.map(d=>d.name),...b.out.map(s=>s.name)])
const sites=[...involved].map(name=>{
  const site=b.sites.find(s=>s.name===name)
  const incoming=b.incoming.find(d=>d.name===name)
  const locked=site?.locked ?? 0
  const before=b.before(name), after=b.after(name)
  const from=routes.flatMap(r=>r.stops.filter(s=>s.dest.name===name).map(s=>({name:r.source.name,n:s.amount})))
  const to=routes.find(r=>r.source.name===name)?.stops.map(s=>({name:s.dest.name,n:s.amount})) ?? []
  return {
    name,locked,before,after,received:incoming?.amount ?? 0,sent:site?b.atSource(site):0,
    movements:[{label:'调入来源',items:from},{label:'调出去向',items:to}].filter(m=>m.items.length)
  }
})
// This total covers the union of origins and destinations, counting each site once.
const totals=sites.reduce((sum,s)=>({
  before:sum.before+s.before, after:sum.after+s.after, locked:sum.locked+s.locked,
  received:sum.received+s.received, sent:sum.sent+s.sent
}),{before:0,after:0,locked:0,received:0,sent:0})
const tab=ref(new URLSearchParams(location.search).get('view')==='stock'?'stock':'routes')
const expanded=ref(sites.find(s=>s.movements.some(m=>m.items.length>1))?.name)
const inventory=ref<HTMLElement>()
async function seeSite(name:string) {
  tab.value='stock'
  expanded.value=name
  await nextTick()
  const index=sites.findIndex(s=>s.name===name)
  const button=inventory.value?.querySelectorAll('button')[index]
  button?.focus({preventScroll:true})
  button?.closest('tbody')?.scrollIntoView({block:'nearest'})
}
</script>

<template>
  <section class="direct alloc-review route-review" data-review>
    <div class="alloc-review-summary">
      <Product :p="b.product" details/>
      <div class="sums">
        <span>调出 <b>{{b.out.length}}</b> 处</span>
        <span>调入 <b>{{b.incoming.length}}</b> 处</span>
        <span>合计调拨 <strong>{{b.total}}</strong> {{b.unit}}</span>
      </div>
    </div>

    <t-tabs v-model="tab" class="review-tabs" aria-label="调拨核对">
      <t-tab-panel value="routes" label="调拨明细"/>
      <t-tab-panel value="stock" label="库存变化"/>
    </t-tabs>

    <div class="review-views">
      <div class="alloc-review-scroll" :inert="tab!=='routes'" role="region" aria-label="调拨明细" tabindex="0">
        <table aria-label="调拨明细" class="alloc-table review-routes">
          <colgroup><col><col><col><col></colgroup>
          <thead>
            <tr>
              <th scope="col">调出地点</th>
              <th scope="col">调入地点</th>
              <th scope="col">购买状态 / 供货方</th>
              <th scope="col" class="num">调拨数量</th>
            </tr>
          </thead>
          <tbody v-for="group in routes" :key="group.source.name" :data-check="group.source.name">
            <tr v-for="(stop,index) in group.stops" :key="stop.dest.name">
              <th v-if="!index" scope="rowgroup" :rowspan="group.stops.length">
                <div class="alloc-review-source">
                  <div class="alloc-review-origin">
                    <span>{{group.source.name}}</span>
                    <span class="alloc-blue">-{{group.amount}} {{b.unit}}</span>
                  </div>
                </div>
              </th>
              <td :data-receiver="stop.dest.name">
                <t-link theme="default" hover="underline" href="#" :aria-label="'查看'+stop.dest.name+'库存变化'"
                  @click.prevent="seeSite(stop.dest.name)">{{stop.dest.name}}</t-link>
                <div class="alloc-sub alloc-review-address" :title="stop.dest.address">{{stop.dest.address}}</div>
              </td>
              <td>
                <div v-for="part in stop.parts" :key="part.l.key" class="review-part">
                  <SiteComposition :position="part.l"/>
                  <span v-if="stop.parts.length>1">{{part.n}}</span>
                </div>
              </td>
              <td class="num route-amount">{{stop.amount}}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div ref="inventory" class="alloc-review-scroll" :inert="tab!=='stock'" role="region" aria-label="库存变化" tabindex="0">
        <table aria-label="库存变化" class="alloc-table review-sites">
          <colgroup><col><col><col><col><col><col><col></colgroup>
          <thead>
            <tr>
              <th scope="col">存储地点</th>
              <th scope="col" class="num">调拨前库存</th>
              <th scope="col" class="num">调入</th>
              <th scope="col" class="num">调出</th>
              <th scope="col" class="num">调拨后库存</th>
              <th scope="col" class="num">锁定库存</th>
              <th scope="col" class="num">可调拨变化</th>
            </tr>
          </thead>
          <tbody v-for="(site,index) in sites" :key="site.name" :data-site-name="site.name">
            <tr>
              <th scope="row">
                <button type="button" class="review-site" :aria-expanded="expanded===site.name"
                  :aria-controls="'site-flow-'+index" @click="expanded=expanded===site.name?undefined:site.name">
                  <ChevronDownIcon v-if="expanded===site.name" aria-hidden="true"/>
                  <ChevronRightIcon v-else aria-hidden="true"/>
                  {{site.name}}
                </button>
              </th>
              <td class="num">{{site.before}}</td>
              <td class="num" :class="{'no-movement':!site.received}">{{site.received?'+'+site.received:'—'}}</td>
              <td class="num" :class="{'no-movement':!site.sent}">{{site.sent?'-'+site.sent:'—'}}</td>
              <td class="num"><b data-after>{{site.after}}</b></td>
              <td class="num">{{site.locked}}</td>
              <td class="num">
                <div class="alloc-review-change">
                  <span>{{site.before-site.locked}}</span><ArrowRightIcon aria-label="变为"/>
                  <b>{{site.after-site.locked}}</b>
                </div>
              </td>
            </tr>
            <tr v-show="expanded===site.name" :id="'site-flow-'+index" class="route-breakdown">
              <td colspan="7">
                <div v-for="movement in site.movements" :key="movement.label" class="review-flow">
                  <span class="alloc-sub">{{movement.label}}</span>
                  <span v-for="part in movement.items" :key="part.name">{{part.name}} <b>{{part.n}}</b></span>
                </div>
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">合计 <span class="alloc-sub">{{sites.length}} 处</span></th>
              <td class="num">{{totals.before}}</td>
              <td class="num">+{{totals.received}}</td>
              <td class="num">-{{totals.sent}}</td>
              <td class="num">{{totals.after}}</td>
              <td class="num">{{totals.locked}}</td>
              <td class="num">
                <div class="alloc-review-change">
                  <span>{{totals.before-totals.locked}}</span><ArrowRightIcon aria-label="变为"/>
                  <span>{{totals.after-totals.locked}}</span>
                </div>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.route-review .alloc-review-summary { margin-bottom:12px }
.review-tabs { flex:none; margin-bottom:16px }
.review-views { display:grid; grid-template-rows:minmax(0,1fr); min-height:0 }
.review-views > div { grid-area:1 / 1; scroll-padding-top:46px; min-width:0 }
.review-views > [inert] { visibility:hidden }
.review-routes col:nth-child(1) { width:23% }
.review-routes col:nth-child(2) { width:40% }
.review-routes col:nth-child(3) { width:25% }
.review-routes col:nth-child(4) { width:12% }
.review-routes .route-amount,.review-sites b { font:var(--td-font-mark-medium) }
.review-part { display:flex; align-items:baseline; gap:8px }
.review-part + .review-part { margin-top:6px }
.review-part > span { font:var(--td-font-mark-medium) }
.review-sites col:nth-child(1) { width:23% }
.review-sites col:is(:nth-child(2),:nth-child(5)) { width:14% }
.review-sites col:is(:nth-child(3),:nth-child(4)) { width:9% }
.review-sites col:nth-child(6) { width:13% }
.review-sites col:nth-child(7) { width:18% }
.review-sites th,.review-sites td { overflow-wrap:anywhere }
.review-sites .no-movement { color:var(--td-text-color-placeholder) }
.review-site {
  display:flex; align-items:center; gap:8px; max-width:100%; padding:0; border:0; text-align:left;
  color:inherit; background:transparent; font:inherit; cursor:pointer; overflow-wrap:anywhere
}
.review-site:hover { color:var(--brand) }
.review-site svg { color:var(--muted); flex:none; font-size:16px }
.review-sites tbody { scroll-margin-block:2px 48px }
.review-sites tfoot { position:sticky; bottom:0; background:var(--td-bg-color-secondarycontainer) }
.review-sites tfoot :is(th,td) { padding-block:12px; font:var(--td-font-mark-medium) }
.review-sites tfoot .alloc-sub { margin-left:4px }
.review-sites tbody > tr:first-child > th { padding-block:16px }
.review-sites .route-breakdown td {
  padding:12px 12px 12px 36px; background:var(--td-bg-color-secondarycontainer)
}
.review-flow { display:flex; align-items:baseline; flex-wrap:wrap; gap:6px 24px; font:var(--small) }
.review-flow + .review-flow { margin-top:8px }
.review-flow b { margin-left:6px; font:var(--td-font-mark-small) }
@media(max-width:900px) {
  .review-sites th.num { font:var(--small) }
  .review-sites col:nth-child(1) { width:21% }
  .review-sites col:is(:nth-child(2),:nth-child(5)) { width:16% }
  .review-sites col:nth-child(7) { width:16% }
}
</style>
