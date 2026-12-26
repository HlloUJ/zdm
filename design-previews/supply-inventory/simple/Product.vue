<script setup lang="ts">
import type {Sku} from './model'
defineProps<{p:Sku; details?:boolean; compact?:boolean}>()
</script>
<template>
  <div class="sku-item">
    <img :src="p.image" :alt="p.name" draggable="false">
    <div>
      <strong>{{p.name}}</strong>
      <div class="sku-code">{{compact?p.spec:(details ? p.spec : p.kind)+' · '+p.id}}</div>
    </div>
  </div>
</template>
