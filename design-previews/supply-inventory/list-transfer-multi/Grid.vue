<script setup lang="ts">
import { computed } from 'vue'
import { LocationIcon } from 'tdesign-icons-vue-next'
import PurchaseStatus from '../simple/PurchaseStatus.vue'
import Amount from './Amount.vue'
import TargetName from './TargetName.vue'
import { useAllocation, qty, type Drop } from './draft'
const b=useAllocation()
const s=computed(()=>b.current)
const minimum = computed(()=>291+s.value.lines.length*168)
const invalid = (d:Drop)=>s.value.lines.some(l=>qty(d,l)>0 && b.left(l)<0)
</script>

<template>
  <div class="alloc-scroll">
    <table class="alloc-table alloc-incoming" :style="{minWidth:minimum+'px'}" :aria-label="s.name+'的调入地点及数量'">
      <colgroup>
        <col :style="{width:s.lines.length===1?'48%':'36%'}"/>
        <col v-for="l in s.lines" :key="l.key"/>
        <col style="width:78px"/>
      </colgroup>
      <thead>
        <tr>
          <th>调入位置</th>
          <th v-for="l in s.lines" :key="l.key" :data-balance="l.key">
            <div class="alloc-kind"><PurchaseStatus :type="l.stockType"/>调拨</div>
            <div class="alloc-sub"><template v-if="l.provider">{{l.provider}} · </template>可售 {{l.limit}} {{b.unit}}</div>
          </th>
          <th class="num">小计</th>
        </tr>
      </thead>
      <tbody>
        <tr v-if="!b.shown.length">
          <td :colspan="2+s.lines.length" class="alloc-blank">添加调入地点后，填写各处的调拨数量</td>
        </tr>
        <tr v-for="d in b.shown" :key="d.id" :data-drop="d.id" :data-empty="b.attempted && !b.atTarget(d)||undefined">
          <td>
            <TargetName :drop="d"/>
            <div class="site-address"><LocationIcon/><span>{{d.to.address}}</span></div>
            <div v-if="b.attempted && !b.atTarget(d)" class="error" role="alert">请至少填写一项数量</div>
          </td>
          <td v-for="l in s.lines" :key="l.key"><Amount :line="l" :drop="d"/></td>
          <td class="num">{{invalid(d)?'—':b.atTarget(d)+' '+b.unit}}</td>
        </tr>
      </tbody>
      <tfoot v-if="b.shown.length">
        <tr>
          <th>本处调出</th>
          <td v-for="l in s.lines" :key="l.key">{{b.left(l)<0?'—':b.assigned(l)+' '+b.unit}}</td>
          <td class="num"><strong>{{b.sourceOverflow(s)?'—':b.atSource(s)+' '+b.unit}}</strong></td>
        </tr>
      </tfoot>
    </table>
  </div>
</template>
