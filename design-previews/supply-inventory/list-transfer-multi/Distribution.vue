<script setup lang="ts">
import { useAllocation } from './draft'
import AddTarget from './AddTarget.vue'
import TargetName from './TargetName.vue'
import Amount from './Amount.vue'
import SiteComposition from '../simple/SiteComposition.vue'
const b=useAllocation()
</script>
<template>
  <div class="alloc-between alloc-title">
    <h3>调入分配<span class="site-count">{{b.drops.length}} 处</span></h3>
    <AddTarget/>
  </div>
  <div class="alloc-scroll">
    <table class="alloc-table alloc-distribute" :style="{minWidth:352+b.goalLines.length*184+'px'}">
      <colgroup><col style="width:238px"/><col v-for="l in b.goalLines" :key="l.key"/><col style="width:105px"/></colgroup>
      <thead>
        <tr>
          <th>调入地点</th>
          <th v-for="l in b.goalLines" :key="l.key">
            <div class="alloc-strong">{{l.warehouse}}</div><SiteComposition :position="l"/>
          </th>
          <th class="num">调入数量</th>
        </tr>
      </thead>
      <tbody>
        <tr class="alloc-plan">
          <th>计划调出</th>
          <td v-for="l in b.goalLines" :key="l.key">{{b.capacity(l)}} {{b.unit}}</td>
          <td class="num">{{b.planned}} {{b.unit}}</td>
        </tr>
        <tr v-if="!b.drops.length">
          <td class="alloc-blank" :colspan="b.goalLines.length+2">添加调入地点后，分配各处的调出数量</td>
        </tr>
        <tr v-for="d in b.drops" :key="d.id">
          <td><TargetName :drop="d"/></td>
          <td v-for="l in b.goalLines" :key="l.key"><Amount :line="l" :drop="d" compact/></td>
          <td class="num">{{b.atTarget(d)}} {{b.unit}}</td>
        </tr>
      </tbody>
      <tfoot><tr>
        <th>待分配</th>
        <td v-for="l in b.goalLines" :key="l.key" :class="{'alloc-error':b.left(l)<0}">{{b.left(l)}} {{b.unit}}</td>
        <td class="num">{{b.balance}} {{b.unit}}</td>
      </tr></tfoot>
    </table>
  </div>
</template>
