<script setup lang="ts">
import {computed} from 'vue'
import type {Preview} from './model'
const props=defineProps<{change:Preview;unit:string}>()
const lines=computed(()=>{
  const c=props.change
  return c.nextOwner
    ? [[c.owner,c.before,c.after],[c.nextOwner,c.nextBefore,c.nextAfter]]
    : [[c.owner+'在本仓',c.before,c.after],['该规格合计',c.totalBefore,c.totalAfter]]
})
</script>
<template>
  <div class="stock-effect">
    <div class="effect-rows">
      <div class="change-line" v-for="[label,left,right] in lines" :key="label">
        <span>{{label}}</span>
        <span class="change-numbers">
          <span>{{left}} {{unit}}</span>
          <t-icon name="arrow-right" aria-label="变为"/>
          <strong>{{right}} {{unit}}</strong>
        </span>
      </div>
    </div>
    <div class="effect-site" v-if="change.nextOwner">
      <span>{{change.warehouse}}</span><strong>本仓合计 {{change.siteAfter}} {{unit}}，数量不变</strong>
    </div>
  </div>
</template>
