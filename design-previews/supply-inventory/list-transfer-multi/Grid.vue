<script setup lang="ts">
import { computed } from 'vue'
import { purchaseLabel } from '../simple/distribution'
import Amount from './Amount.vue'
import TargetName from './TargetName.vue'
import { destinationLayout } from './destinationLayout'
import { useAllocation, qty, type Drop } from './draft'
const b=useAllocation()
const s=computed(()=>b.current)
const invalid = (d:Drop)=>s.value.lines.some(l=>qty(d,l)>0 && b.left(l)<0)
</script>

<template>
  <div v-if="!b.shown.length" class="alloc-blank">
    <t-empty title="暂无调入地点"/>
  </div>
  <div v-else class="alloc-incoming alloc-scroll" :data-layout="destinationLayout"
    :aria-label="s.name+'的调入位置及数量'" role="group">
    <div v-if="destinationLayout==='table'" class="alloc-column-head" aria-hidden="true">
      <span>位置名称</span><span>调拨数量</span><span>小计</span>
    </div>
    <section v-for="d in b.shown" :key="d.id" :data-drop="d.id" :aria-label="b.name(d)"
      :data-empty="b.attempted && !b.atTarget(d)||undefined">
      <TargetName :drop="d" :invalid="invalid(d)"/>
      <div class="alloc-quantities">
        <div v-for="l in s.lines" :key="l.key" :data-balance="l.key">
          <label :for="'alloc-'+d.id+'-'+l.key">
            {{purchaseLabel(l.stockType)}}调拨<span v-if="l.provider" class="alloc-sub"><span v-if="destinationLayout!=='table'"> · </span>{{l.provider}}</span>
          </label>
          <Amount :line="l" :drop="d"/>
        </div>
      </div>
      <div v-if="b.attempted && !b.atTarget(d)" class="error" role="alert">请至少填写一项数量</div>
    </section>
  </div>
</template>
