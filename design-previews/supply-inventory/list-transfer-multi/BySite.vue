<script setup lang="ts">
import { computed } from 'vue'
import { Textarea as TTextarea } from 'tdesign-vue-next'
import { LocationIcon } from 'tdesign-icons-vue-next'
import { own, external } from '../simple/stock'
import PurchaseStatus from '../simple/PurchaseStatus.vue'
import { useAllocation } from './draft'
import AddTarget from './AddTarget.vue'
import Grid from './Grid.vue'

const b=useAllocation()
const site=computed(()=>b.current)
</script>
<template>
  <div class="split-workspace alloc-split">
    <section class="site-browser" aria-label="调出位置">
      <div class="browser-heading"><h3>调出位置<span class="site-count">{{b.sites.length}} 处</span></h3></div>
      <div class="site-options">
        <button v-for="s of b.sites" :key="s.name" type="button" class="site-option" :data-origin="s.name"
          :title="s.address" :aria-current="s.name===site.name?'true':undefined" :disabled="!s.limit"
          @click="b.origin=s.name">
          <span class="option-main">
            <span class="option-title"><span>{{s.name}}</span></span>
            <span v-if="b.sourceOverflow(s)" class="alloc-error">数量超限</span>
            <span v-else-if="b.atSource(s)" class="option-amount">-{{b.atSource(s)}}</span>
          </span>
          <span class="option-meta">{{s.lines[0].place}} · 可调拨库存 {{s.available}} {{b.unit}}</span>
        </button>
      </div>
    </section>
    <section class="entry-panel" :key="site.name" :data-current-origin="site.name" aria-label="调拨明细">
      <div class="entry-heading">
        <div class="entry-identity">
          <div class="entry-name"><h3>{{site.name}}</h3></div>
          <div class="site-address"><LocationIcon/><span>{{site.address || '暂未登记地址'}}</span></div>
        </div>
      </div>
      <dl class="alloc-stock" :aria-label="site.name+'库存明细'">
        <div><dt>总库存</dt><dd>{{site.total}} {{b.unit}}</dd></div>
        <div><dt>锁定库存</dt><dd>{{site.locked}} {{b.unit}}</dd></div>
        <div><dt>可售库存</dt><dd class="alloc-strong">{{site.available}} {{b.unit}}</dd></div>
        <div class="alloc-breakdown"><dt><PurchaseStatus :type="own"/>可售</dt><dd>{{site.paidAvailable}} {{b.unit}}</dd></div>
        <div><dt><PurchaseStatus :type="external"/>可售</dt><dd>{{site.available-site.paidAvailable}} {{b.unit}}</dd></div>
      </dl>
      <div class="alloc-between alloc-title">
        <h3>调入地点<span class="site-count">{{b.shown.length}} 处</span></h3>
        <AddTarget/>
      </div>
      <Grid/>
      <label class="alloc-note"><span>备注</span>
        <TTextarea v-model="site.note" :maxlength="200" :autosize="{minRows:1,maxRows:4}"
          :aria-label="site.name+'调拨备注'" placeholder="请输入备注"/>
      </label>
    </section>
  </div>
</template>
