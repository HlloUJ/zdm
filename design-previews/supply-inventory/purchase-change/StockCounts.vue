<script setup lang="ts">
import { computed } from 'vue'
import type { Position } from '../simple/detail'

const props = defineProps<{ position: Position }>()
const counts = computed(() => [
  ['总库存', props.position.total],
  ['锁定库存', props.position.locked],
  ['可售库存', props.position.available],
])
</script>

<template>
  <dl class="stock-counts" aria-label="变更前库存">
    <div v-for="[label, amount] of counts" :key="label">
      <dt>{{ label }}</dt>
      <dd>{{ amount }}</dd>
    </div>
  </dl>
</template>
