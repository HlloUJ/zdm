<script setup lang="ts">
import { computed } from 'vue'
import { lookup } from '../receipt/locations'
import { phoneText, siteContacts, type Position } from './detail'

const props=defineProps<{position:Position}>()
const contact=computed(()=>siteContacts[props.position.warehouse])
const tenantType=computed(()=>lookup(props.position.organisation)?.tenantType)
</script>

<template>
  <div class="site-address" :data-site-info="position.warehouse">
    <div class="location-identity" :data-site="position.warehouse">
      <span class="detail-site-name">{{position.warehouse}}</span>
      <span v-if="tenantType" class="detail-secondary">租户 · {{tenantType}}</span>
    </div>
    <span class="detail-secondary" data-address>{{position.address || '暂未登记地址'}}</span>
    <span class="detail-secondary">联系人：<span data-site-contact>{{contact?.name || '-'}}</span></span>
    <span class="detail-secondary">联系方式：<span data-site-phone>{{contact?.phone ? phoneText(contact.phone) : '-'}}</span></span>
  </div>
</template>

<style scoped>
.site-address {
  display:grid;
  grid-template-columns:fit-content(26%) minmax(0,24em) 8em max-content;
  align-items:baseline;
  gap:var(--td-comp-margin-xs) var(--td-comp-margin-xl);
  white-space:normal;
  overflow-wrap:anywhere;
}
.location-identity {
  display:flex;
  align-items:baseline;
  flex-wrap:wrap;
  min-width:7em;
  gap:var(--td-comp-margin-xs) var(--td-comp-margin-m);
}
@container (max-width:760px) {
  .site-address { grid-template-columns:fit-content(40%) minmax(0,1fr); column-gap:var(--td-comp-margin-l); }
}
</style>
