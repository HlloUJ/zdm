<script setup lang="ts">
import { ArrowRightIcon } from 'tdesign-icons-vue-next'
import Product from '../simple/Product.vue'
import SiteComposition from '../simple/SiteComposition.vue'
import { useAllocation } from './draft'
const b=useAllocation()
</script>
<template>
  <section class="direct alloc-review" data-review>
    <Product :p="b.product" details/>
    <section v-for="dest in b.incoming" :key="dest.name" :data-check="dest.name" class="alloc-section">
      <div class="alloc-between alloc-receipt">
        <div><div class="alloc-sub">调入地点</div>
          <div class="alloc-strong">{{dest.name}} <span class="alloc-blue">+{{dest.amount}} {{b.unit}}</span></div>
          <div class="alloc-sub">{{dest.address}}</div>
        </div>
        <div class="overall">
          <span>调拨前后库存</span>
          <div><b>{{b.before(dest.name)}}</b><ArrowRightIcon/><b data-after>{{b.after(dest.name)}}</b>{{b.unit}}</div>
        </div>
      </div>
      <table class="alloc-table">
        <thead><tr><th>调出地点</th><th>购买状态 / 供货方</th><th class="num">调拨数量</th></tr></thead>
        <tbody><tr v-for="row in dest.rows" :key="row.l.key" data-leg>
          <td>{{row.l.warehouse}}</td><td><SiteComposition :position="row.l"/></td><td class="num">{{row.n}} {{b.unit}}</td>
        </tr></tbody>
      </table>
    </section>
    <section v-if="b.noted.length" class="alloc-confirm-notes">
      <div class="alloc-strong">调出位置备注</div>
      <div v-for="s of b.noted" :key="s.name" class="alloc-confirm-note" :data-site-note="s.name">
        <span class="alloc-sub">{{s.name}}</span><span>{{s.note.trim()}}</span>
      </div>
    </section>
    <div class="batch"><div class="sums">
      <span>调出 <b>{{b.out.length}}</b> 处</span>
      <span>调入 <b>{{b.incoming.length}}</b> 处</span>
      <span>合计调拨 <strong>{{b.total}}</strong> {{b.unit}}</span>
    </div></div>
  </section>
</template>
