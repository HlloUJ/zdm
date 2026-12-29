<script setup lang="ts">
import { computed } from 'vue'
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
          <span class="option-meta">{{s.lines[0].place}} · 可售库存 {{s.limit}} {{b.unit}}</span>
        </button>
      </div>
    </section>
    <section class="entry-panel" :key="site.name" :data-current-origin="site.name" aria-label="调入地点">
      <div class="alloc-between alloc-title">
        <h3>调入地点<span class="site-count">{{b.shown.length}} 处</span></h3>
        <AddTarget/>
      </div>
      <Grid/>
    </section>
  </div>
</template>
