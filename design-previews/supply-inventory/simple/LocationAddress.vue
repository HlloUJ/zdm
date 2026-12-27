<script setup lang="ts">
import { computed } from 'vue'
import { phoneText, siteContacts, type Position } from './detail'

const props=defineProps<{position:Position}>()
const contact=computed(()=>siteContacts[props.position.warehouse])
</script>

<template>
  <div class="site-address detail-secondary" :data-site-info="position.warehouse">
    <span data-address>{{position.address || '暂未登记地址'}}</span>
    <span>联系人：<span data-site-contact>{{contact?.name || '暂未登记'}}</span></span>
    <span>联系方式：<span data-site-phone>{{contact?.phone ? phoneText(contact.phone) : '暂未登记'}}</span></span>
  </div>
</template>

<style scoped>
.site-address {
  display:grid;
  grid-template-columns:minmax(0,28em) 9em max-content;
  gap:var(--td-comp-margin-xs) var(--td-comp-margin-xl);
  white-space:normal;
  overflow-wrap:anywhere;
}
@container (max-width:650px) {
  .site-address { grid-template-columns:9em minmax(0,1fr); }
  [data-address] { grid-column:1 / -1; }
}
</style>
