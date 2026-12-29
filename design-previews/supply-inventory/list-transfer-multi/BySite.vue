<script setup lang="ts">
import { computed } from 'vue'
import { LocationIcon, ArrowRightIcon } from 'tdesign-icons-vue-next'
import SiteComposition from '../simple/SiteComposition.vue'
import { purchaseLabel } from '../simple/distribution'
import { plan, useAllocation } from './draft'
import AddTarget from './AddTarget.vue'
import TargetName from './TargetName.vue'
import Amount from './Amount.vue'
import Grid from './Grid.vue'

const b=useAllocation()
const from=plan==='06'
const s=computed(()=>b.current)
const dest=computed(()=>b.selected)
</script>
<template>
  <div class="split-workspace alloc-split">
    <section v-if="from" class="site-browser">
      <div class="browser-heading"><h3>调出地点<span class="site-count">{{b.sites.length}} 处</span></h3></div>
      <div class="site-options">
        <button v-for="site of b.sites" :key="site.name" type="button" class="site-option" :data-origin="site.name"
          :aria-current="site.name===s.name?'true':undefined" @click="b.origin=site.name">
          <span class="option-main">
            <span class="option-title"><span>{{site.name}}</span></span>
            <span v-if="b.sourceOverflow(site)" class="alloc-error">数量超限</span>
            <span v-else-if="b.atSource(site)" class="option-amount">-{{b.atSource(site)}}</span>
          </span>
          <span class="option-meta">可调拨 {{site.limit}} {{b.unit}}</span>
        </button>
      </div>
    </section>
    <section v-else class="site-browser">
      <div class="browser-heading"><h3>调入地点<span class="site-count">{{b.drops.length}} 处</span></h3></div>
      <div class="site-options" v-if="b.drops.length">
        <button v-for="d in b.drops" :key="d.id" type="button" class="site-option" :data-recipient="b.name(d)"
          :aria-current="dest.id===d.id?'true':undefined" @click="b.active=d.id">
          <span class="option-main">
            <span class="option-title"><span>{{b.name(d)}}</span></span>
            <span v-if="b.targetOverflow(d)" class="alloc-error">数量超限</span>
            <span v-else-if="b.atTarget(d)" class="option-amount">+{{b.atTarget(d)}}</span>
          </span>
          <span class="option-meta">{{d.to?.place}} · 当前库存 {{b.before(b.name(d))}} {{b.unit}}</span>
        </button>
      </div>
      <AddTarget/>
    </section>
    <section class="entry-panel" v-if="from" :key="s.name">
      <div class="entry-heading">
        <div class="entry-identity">
          <h3>{{s.name}}</h3>
          <div class="site-address"><LocationIcon/>{{s.address}}</div>
        </div>
        <div class="local-stock">
          <span>剩余可调拨</span>
          <div class="stock">{{Math.max(s.limit-b.atSource(s),0)}} {{b.unit}}</div>
        </div>
      </div>
      <table class="alloc-stock">
        <thead><tr><th>购买状态 / 供货方</th><th>总库存</th><th>锁定库存</th><th>可售库存</th></tr></thead>
        <tbody><tr v-for="l in s.lines" :key="l.key">
          <td><SiteComposition :position="l"/></td><td>{{l.total}}</td><td>{{l.locked}}</td><td>{{l.limit}}</td>
        </tr></tbody>
      </table>
      <div class="alloc-between alloc-title">
        <h3>调入地点<span class="site-count">{{b.drops.length}} 处</span></h3>
        <AddTarget/>
      </div>
      <div class="alloc-scroll" v-if="b.drops.length">
        <table class="alloc-table alloc-byfrom" :style="{minWidth:(225+s.lines.length*166)+'px'}">
          <thead><tr><th>详细位置</th>
            <th v-for="l in s.lines" :key="l.key">{{s.lines.length===1?'调拨数量':purchaseLabel(l.stockType)+'调拨'}}
              <div class="alloc-sub" v-if="l.provider&&s.lines.length>2">{{l.provider}}</div>
            </th>
          </tr></thead>
          <tbody><tr v-for="d in b.drops" :key="d.id">
            <td><TargetName :drop="d"/></td>
            <td v-for="l in s.lines" :key="l.key"><Amount :line="l" :drop="d" compact/></td>
          </tr></tbody>
        </table>
      </div>
      <div v-else class="alloc-empty">添加调入地点后，分别填写调拨数量</div>
    </section>
    <section class="entry-panel" v-else-if="dest" :key="dest.id">
      <div class="entry-heading">
        <div class="entry-identity">
          <TargetName :drop="dest"/>
          <div class="site-address"><LocationIcon/>{{dest.to?.address}}</div>
        </div>
        <div class="local-stock" v-if="!b.overflow">
          <span>调拨前后库存</span>
          <div class="stock">{{b.before(b.name(dest))}} <ArrowRightIcon/><b>{{b.after(b.name(dest))}}</b> {{b.unit}}</div>
        </div>
      </div>
      <Grid/>
    </section>
    <section v-else class="entry-panel alloc-empty">添加调入地点后，按来源填写调入数量</section>
  </div>
</template>
