<script setup lang="ts">
import { computed } from 'vue'
import { purchaseLabel } from '../distribution'
import Amount from './Amount.vue'
import TargetName from './TargetName.vue'
import { useAllocation } from './draft'
const b=useAllocation()
const s=computed(()=>b.current)
</script>

<template>
  <div v-if="!b.shown.length" class="alloc-blank">
    <t-empty title="暂无调入地点"/>
  </div>
  <div v-else class="alloc-incoming alloc-scroll" data-layout="stack"
    :aria-label="s.name+'的调入地点及数量'" role="group">
    <section v-for="d in b.shown" :key="d.id" :data-drop="d.id" :aria-label="b.targetLabel(d)"
      :data-empty="b.attempted && !b.atTarget(d)||undefined">
      <TargetName :drop="d"/>
      <div class="alloc-quantities">
        <div v-for="l in s.lines" :key="l.key" :data-balance="l.key">
          <label :for="'alloc-'+d.id+'-'+l.key">
            {{purchaseLabel(l.stockType)}}调拨<span v-if="l.provider" class="alloc-sub"> · {{l.provider}}</span>
          </label>
          <Amount :line="l" :drop="d"/>
        </div>
      </div>
      <div v-if="b.attempted && !b.atTarget(d)" class="error" role="alert">请至少填写一项数量</div>
    </section>
  </div>
</template>
