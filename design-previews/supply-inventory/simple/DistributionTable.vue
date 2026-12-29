<script setup lang="ts">
import { computed, nextTick, ref, shallowRef } from 'vue'
import { Card as TCard } from 'tdesign-vue-next'
import DistributionSummary from './DistributionSummary.vue'
import LocationCard from './LocationCard.vue'
import TransferPreview from './TransferPreview.vue'
import { useWorkspace } from './detailState'
import { distribution, type LocationScope } from './distribution'
import type { Position } from './detail'

defineProps<{compact:boolean; narrow:boolean}>()
const { info, selectedLocation, panelWidth, operateAt } = useWorkspace()
const groups=computed(()=>distribution(info.value.positions))
const selected=computed(()=>groups.value.find(group=>group.name===selectedLocation.value)!)
const container=ref<HTMLElement>()
const transfer=shallowRef<Position>()
function revealDetails(){
  nextTick(()=>{
    const el=container.value
    if (el && el.getBoundingClientRect().top<parseFloat(getComputedStyle(el).scrollMarginTop))
      el.scrollIntoView({block:'start'})
  })
}
function choose(name:LocationScope){
  selectedLocation.value=name
  revealDetails()
}
const side=computed(()=>Math.max(178,Math.min(252,Math.round(panelWidth.value*0.23))))
</script>

<template>
  <div class="detail-list distribution" ref="container" :style="{'--summary-width':side+'px'}">
    <DistributionSummary :items="groups" :selected="selectedLocation" @select="choose"/>
    <div id="location-details" role="region" :aria-label="selectedLocation+'明细'">
      <LocationCard v-for="site in selected.sites" :key="site.warehouse" :site="site" @transfer="transfer=$event" @operate="operateAt"/>
      <TCard v-if="!selected.sites.length" :bordered="false">
        <t-empty :description="selectedLocation==='总体汇总'?'该规格暂无库存':selectedLocation+'暂无库存'"/>
      </TCard>
    </div>
    <TransferPreview v-if="transfer" :product="info.product" :source="transfer" @close="transfer=undefined"/>
  </div>
</template>

<style scoped>
.distribution {
  display:grid;
  grid-template-columns:var(--summary-width) minmax(0,1fr);
  gap:var(--detail-gap);
  font-variant-numeric:tabular-nums;
}
.detail-stacked .distribution { grid-template-columns:minmax(0,1fr); }
#location-details {
  min-width:0;
  container-type:inline-size;
  display:grid;
  grid-template-columns:minmax(0,1fr);
  gap:var(--td-comp-margin-m);
  align-content:start;
}
</style>
