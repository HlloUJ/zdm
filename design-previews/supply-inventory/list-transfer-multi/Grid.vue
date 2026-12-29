<script setup lang="ts">
import { computed } from 'vue'
import { LocationIcon } from 'tdesign-icons-vue-next'
import { purchaseLabel } from '../simple/distribution'
import Amount from './Amount.vue'
import TargetName from './TargetName.vue'
import { useAllocation, qty, type Drop } from './draft'
const b=useAllocation()
const s=computed(()=>b.current)
const invalid = (d:Drop)=>s.value.lines.some(l=>qty(d,l)>0 && b.left(l)<0)
</script>

<template>
  <div v-if="!b.shown.length" class="alloc-blank">
    <t-empty title="暂无调入地点"/>
  </div>
  <div v-else class="alloc-incoming" :aria-label="s.name+'的调入地点及数量'" role="group">
    <div class="alloc-scroll">
      <section v-for="d in b.shown" :key="d.id" :data-drop="d.id" :aria-label="b.name(d)"
        :data-empty="b.attempted && !b.atTarget(d)||undefined">
        <div class="alloc-place-info">
          <TargetName :drop="d"/>
          <div class="site-address" :title="d.to.address"><LocationIcon/><span>{{d.to.address}}</span></div>
          <div class="alloc-subtotal"><span class="alloc-sub">小计</span> {{invalid(d)?'—':b.atTarget(d)+' '+b.unit}}</div>
        </div>
        <div class="alloc-quantities">
          <div v-for="l in s.lines" :key="l.key" :data-balance="l.key">
            <label class="alloc-sub" :for="'alloc-'+d.id+'-'+l.key">
              {{purchaseLabel(l.stockType)}}调拨<span v-if="l.provider"> · {{l.provider}}</span>
            </label>
            <Amount :line="l" :drop="d"/>
          </div>
        </div>
        <div v-if="b.attempted && !b.atTarget(d)" class="error" role="alert">请至少填写一项数量</div>
      </section>
    </div>
    <div class="alloc-source-sum">
      <span>本处调出</span>
      <span v-for="l in s.lines" :key="l.key">
        <span class="alloc-sub">{{purchaseLabel(l.stockType)}}<template v-if="l.provider && s.lines.length>2"> · {{l.provider}}</template></span>
        {{b.left(l)<0?'—':b.assigned(l)+' '+b.unit}}
      </span>
      <strong>{{b.sourceOverflow(s)?'—':b.atSource(s)+' '+b.unit}}</strong>
    </div>
  </div>
</template>
