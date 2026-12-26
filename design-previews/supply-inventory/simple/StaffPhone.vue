<script setup lang="ts">
import DetailCopy from './DetailCopy.vue'
import {phoneText, type Staff} from './detail'
defineProps<{ person: Staff }>()
</script>

<template>
  <span class="contact-number" :data-phone="person.phone">
    <template v-if="person.phone">{{phoneText(person.phone)}}<DetailCopy :label="'复制'+person.name+'的电话'" :value="person.phone" /></template>
    <span v-else class="detail-muted">暂未登记</span>
  </span>
</template>
