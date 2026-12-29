<script setup lang="ts">
import { computed } from 'vue'
import SiteComposition from '../simple/SiteComposition.vue'
import Amount from './Amount.vue'
import AddTarget from './AddTarget.vue'
import TargetName from './TargetName.vue'
import { useAllocation, plan } from './draft'
const b=useAllocation()
const matrix = plan==='07'
const byTarget = plan==='08'
const columns = computed(()=>matrix?b.drops:byTarget&&b.selected?[b.selected]:[])
const minimum = computed(()=>matrix?Math.max(790,534+Math.max(columns.value.length,1)*164):byTarget?602:672)
</script>

<template>
  <div class="alloc-between alloc-title" v-if="matrix || b.start">
    <h3>调出明细<span class="site-count">{{ b.sites.length }} 处</span></h3>
    <AddTarget v-if="matrix"/>
  </div>
  <div class="alloc-scroll">
    <table class="alloc-table alloc-grid" :style="{minWidth:minimum+'px'}">
      <colgroup>
        <col :style="{width:matrix?'154px':'23%'}"/>
        <col :style="{width:matrix?'196px':'26%'}"/>
        <col :style="{width:matrix?'84px':'12%'}"/>
        <col v-if="matrix" style="width:100px"/>
        <col v-if="byTarget" style="width:15%"/>
      </colgroup>
      <thead>
        <tr>
          <th class="alloc-fix">调出地点</th><th class="alloc-fix-status">购买状态 / 供货方</th><th class="num">可调拨</th>
          <th v-if="matrix" class="num">剩余可调</th>
          <th v-if="b.start">调出数量</th>
          <th v-else-if="byTarget" class="num">已分至他处</th>
          <th v-else-if="!columns.length">调入地点</th>
          <th v-for="d in columns" :key="d.id">
            <TargetName v-if="matrix" :drop="d"/>
            <template v-else>本处调入</template>
          </th>
        </tr>
      </thead>
      <tbody><template v-for="(s,j) in b.sites" :key="s.name">
        <tr v-for="(l,i) in s.lines" :key="l.key">
          <th v-if="!i" class="alloc-fix" scope="rowgroup" :rowspan="s.lines.length" :title="s.address">
            {{s.name}}
            <div v-if="matrix && b.atSource(s) && !b.sourceOverflow(s)" class="alloc-sub">调出 {{b.atSource(s)}} {{b.unit}}</div>
          </th>
          <td class="alloc-fix-status"><SiteComposition :position="l"/></td>
          <td class="num">{{l.limit}}</td>
          <td v-if="matrix" class="num" :class="{'alloc-error':b.left(l)<0}">{{b.left(l)<0?'超 '+(-b.left(l)):b.left(l)}}</td>
          <td v-if="b.start"><Amount :line="l"/></td>
          <td v-else-if="byTarget" class="num">{{b.assigned(l)-Number(b.selected.amounts[l.key]||0)}}</td>
          <td v-else-if="!columns.length&&!i&&!j" :rowspan="b.lines.length" class="alloc-blank">添加调入地点后，在对应列填写数量</td>
          <td v-for="d in columns" :key="d.id"><Amount :line="l" :drop="d" compact/></td>
        </tr>
      </template></tbody>
      <tfoot v-if="matrix && columns.length">
        <tr><th class="alloc-fix" colspan="2">合计调入</th><td/><td/>
          <td v-for="d in columns" :key="d.id">
            <strong v-if="!b.targetOverflow(d)" :data-incoming="b.name(d)">{{b.atTarget(d)}} {{b.unit}}</strong>
            <span v-else class="alloc-error">数量超限</span>
          </td>
        </tr>
      </tfoot>
    </table>
  </div>
</template>
