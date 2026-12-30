<script setup lang="ts">
import { metrics, type Product } from './model'
defineProps<{ p: Product }>()
</script>
<template>
  <dl class="equation">
    <div v-for="(title,k) in metrics" :key="k">
      <dt>{{title}}</dt>
      <dd :class="{available:k==='free' && p.free>0}">{{p[k]}} <small>{{p.unit}}</small></dd>
    </div>
  </dl>
</template>
