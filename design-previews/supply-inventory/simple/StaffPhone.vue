<script setup lang="ts">
import {phoneText, type Staff} from './detail'
defineProps<{ person: Staff }>()
</script>

<template>
  <span class="contact-number" :data-phone="person.phone">
    <template v-if="person.phone">{{phoneText(person.phone)}}</template>
    <span v-else class="detail-muted">暂未登记</span>
  </span>
</template>
