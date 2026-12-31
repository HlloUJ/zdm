<script setup lang="ts">
import { computed } from 'vue'
import { Textarea as TTextarea } from 'tdesign-vue-next'
import { LocationIcon } from 'tdesign-icons-vue-next'
import { stockTypes } from '../simple/stock'
import { purchaseLabel } from '../simple/distribution'
import SiteComposition from '../simple/SiteComposition.vue'
import { useAllocation } from './draft'
import AddTarget from './AddTarget.vue'
import Grid from './Grid.vue'
import StorageName from './StorageName.vue'

const emit=defineEmits<{select:[name:string]}>()
const b=useAllocation()
const site=computed(()=>b.current)
// Reserve both inputs for a mixed SKU so that switching sources does not move the dialog.
const paired=computed(()=>b.sites.some(s=>s.lines.length>1))
const stockGroups=computed(()=>stockTypes.map(type=>({
  type, rows:site.value.lines.filter(row=>row.stockType===type)
})).filter(group=>group.rows.length))
</script>
<template>
  <div class="split-workspace alloc-split">
    <section class="site-browser" aria-label="调出地点">
      <div class="browser-heading"><h3>调出地点<span class="site-count">{{b.sites.length}} 处</span></h3></div>
      <div class="site-options">
        <button v-for="s of b.sites" :key="s.name" type="button" class="site-option" :data-origin="s.name"
          :aria-current="s.name===site.name?'true':undefined" :disabled="!s.limit"
          @click="emit('select',s.name)">
          <span class="option-main">
            <span class="option-title"><span>{{s.name}}</span></span>
            <span class="alloc-status">
              <span v-if="b.sourceOverflow(s)" class="alloc-error">数量超限</span>
              <span v-else-if="b.atSource(s)" class="option-amount">-{{b.atSource(s)}}</span>
            </span>
          </span>
          <span class="option-meta">
            <span>可调拨 {{s.available}}</span>
            <span v-if="b.issueAt(s.name)" class="alloc-error">{{b.issueAt(s.name)}}</span>
          </span>
        </button>
      </div>
    </section>
    <section class="entry-panel alloc-origin" :key="site.name" :data-current-origin="site.name" aria-label="调出地点详情">
      <div class="entry-heading">
        <div class="entry-identity">
          <div class="entry-name">
            <h3 class="alloc-origin-title"><StorageName :storage="site.storage"/></h3>
          </div>
          <div class="site-address"><LocationIcon/><span>{{site.address || '暂未登记地址'}}</span></div>
        </div>
        <div class="local-stock">
          <span>当前库存</span>
          <div class="stock"><span>{{site.total}}</span>{{b.unit}}</div>
        </div>
      </div>
      <section v-for="group in stockGroups" :key="group.type" class="alloc-stock"
        :aria-label="purchaseLabel(group.type)+'库存'">
        <div v-for="row of group.rows" :key="row.key" :data-stock-row="row.key">
          <SiteComposition :position="row"/>
          <dl class="alloc-balances">
            <div><dt>总库存</dt><dd>{{row.total}}</dd></div>
            <div><dt>锁定库存</dt><dd>{{row.locked}}</dd></div>
            <div><dt>可售库存</dt><dd :class="{ 'detail-zero': row.available <= 0 }">{{row.available}}</dd></div>
          </dl>
          <div class="alloc-assigned" :id="'alloc-assigned-'+row.key" :data-assigned="row.key">
            <span>累计调拨</span>
            <span><b :class="{ 'over-limit': b.assigned(row)>row.limit }">{{b.assigned(row)}}</b> / {{row.limit}}</span>
          </div>
        </div>
      </section>
    </section>
    <section class="entry-panel alloc-destinations" :class="{ 'alloc-paired':paired }" :key="'to-'+site.name" :aria-label="site.name+'的调入地点和备注'">
      <div class="alloc-between alloc-title">
        <h3>调入地点<span class="site-count">{{b.shown.length}} 处</span></h3>
        <AddTarget/>
      </div>
      <Grid/>
      <label class="entry-field full-line alloc-note"><span>备注</span>
        <TTextarea v-model="site.note" :maxlength="200" :autosize="{minRows:2,maxRows:4}" name="site-note"
          :aria-label="site.name+'调拨备注'" placeholder="请输入备注"/>
      </label>
    </section>
  </div>
</template>
