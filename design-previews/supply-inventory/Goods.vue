<script setup lang="ts">
import type { Product } from './model'
defineProps<{p:Product, compact?:boolean, large?:boolean}>()
</script>
<template>
  <div class="goods" :class="{large,compact}">
    <img :src="p.image" :alt="p.name" draggable="false">
    <div>
      <strong>{{p.name}}</strong>
      <div :class="compact?'secondary':'minor'">{{compact ? p.spec : p.kind+' · '+p.id}}</div>
      <div v-if="large" class="secondary">{{p.spec}}</div>
    </div>
  </div>
</template>
