<script setup lang="ts">
import { computed } from 'vue'
import { Textarea as TTextarea } from 'tdesign-vue-next'
import { LocationIcon } from 'tdesign-icons-vue-next'
import SiteComposition from '../simple/SiteComposition.vue'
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
        <div class="alloc-balances">
          <div class="local-stock">
            <span>当前库存</span>
            <div class="stock"><span>{{site.total}}</span>{{b.unit}}</div>
          </div>
          <template v-if="site.lines.length > 1">
            <div class="local-stock">
              <span>锁定库存</span>
              <div class="stock"><span>{{site.locked}}</span>{{b.unit}}</div>
            </div>
            <div class="local-stock">
              <span>可售库存</span>
              <div class="stock"><span>{{site.available}}</span>{{b.unit}}</div>
            </div>
          </template>
        </div>
      </div>
      <div class="alloc-stock">
        <table :aria-label="site.name+'库存明细'">
          <colgroup><col/><col span="3" class="stock-figure"/></colgroup>
          <thead>
            <tr><th scope="col">购买状态 / 供货方</th><th scope="col">总库存</th><th scope="col">锁定库存</th><th scope="col">可售库存</th></tr>
          </thead>
          <tbody>
            <tr v-for="row of site.lines" :key="row.key" :data-stock-row="row.key">
              <th scope="row"><SiteComposition :position="row"/></th>
              <td>{{row.total}}</td>
              <td>{{row.locked}}</td>
              <td :class="{ 'detail-zero': row.available <= 0 }">{{row.available}}</td>
            </tr>
          </tbody>
        </table>
      </div>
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
