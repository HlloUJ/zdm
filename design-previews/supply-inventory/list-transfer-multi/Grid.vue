<script setup lang="ts">
import { computed } from 'vue'
import { LocationIcon } from 'tdesign-icons-vue-next'
import { purchaseLabel } from '../simple/distribution'
import Amount from './Amount.vue'
import TargetName from './TargetName.vue'
import { useAllocation, qty, type Drop } from './draft'
const b=useAllocation()
const s=computed(()=>b.current)
const minimum = computed(()=>291+s.value.lines.length*168)
const invalid = (d:Drop)=>s.value.lines.some(l=>qty(d,l)>0 && b.left(l)<0)
</script>

<template>
  <div v-if="!b.shown.length" class="alloc-blank">
    <t-empty title="暂无调入地点"/>
  </div>
  <div v-else class="alloc-scroll">
    <table class="alloc-table alloc-incoming" :style="{minWidth:minimum+'px'}" :aria-label="s.name+'的调入地点及数量'">
      <colgroup>
        <col :style="{width:s.lines.length===1?'48%':'45%'}"/>
        <col v-for="l in s.lines" :key="l.key"/>
        <col style="width:68px"/>
      </colgroup>
      <thead>
        <tr>
          <th>调入位置</th>
          <th v-for="l in s.lines" :key="l.key" :data-balance="l.key">
            {{purchaseLabel(l.stockType)}}调拨<span v-if="l.provider" class="alloc-sub"> · {{l.provider}}</span>
          </th>
          <th class="num">小计</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="d in b.shown" :key="d.id" :data-drop="d.id" :data-empty="b.attempted && !b.atTarget(d)||undefined">
          <td>
            <TargetName :drop="d"/>
            <div class="site-address" :title="d.to.address"><LocationIcon/><span>{{d.to.address}}</span></div>
            <div v-if="b.attempted && !b.atTarget(d)" class="error" role="alert">请至少填写一项数量</div>
          </td>
          <td v-for="l in s.lines" :key="l.key"><Amount :line="l" :drop="d"/></td>
          <td class="num">{{invalid(d)?'—':b.atTarget(d)+' '+b.unit}}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <th>本处调出</th>
          <td v-for="l in s.lines" :key="l.key">{{b.left(l)<0?'—':b.assigned(l)+' '+b.unit}}</td>
          <td class="num"><strong>{{b.sourceOverflow(s)?'—':b.atSource(s)+' '+b.unit}}</strong></td>
        </tr>
      </tfoot>
    </table>
  </div>
</template>
