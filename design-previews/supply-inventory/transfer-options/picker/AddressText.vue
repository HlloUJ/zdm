<script setup lang="ts">
import { computed } from 'vue'
import { addressText, type Choice } from './directory'

const props=defineProps<{item:Choice}>()

// Keep designations such as “A 区” and “8 号库” together without changing the address text.
const parts=computed(()=>addressText(props.item).split(/(\b[A-Za-z0-9]+ +\p{Script=Han}+)/u))
</script>

<template>
  <span>
    <span v-for="(part,i) in parts" :key="i" :class="{'address-unit':i%2===1}">{{part}}</span>
  </span>
</template>
