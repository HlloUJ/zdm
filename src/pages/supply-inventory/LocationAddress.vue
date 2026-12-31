<script setup lang="ts">
import { computed } from 'vue'
import { LocationIcon } from 'tdesign-icons-vue-next'
import { useDirectory } from './locations'
import { phoneText, type Position } from './detail'

const {lookup}=useDirectory()
const props=defineProps<{position:Position; forIssue?:boolean}>()
const contact=computed(()=>({name:props.position.contact,phone:props.position.phone}))
const tenantType=computed(()=>lookup(props.position.organisation)?.tenantType)
</script>

<template>
  <div class="site-address" :class="{'issue-address':forIssue}" :data-site-info="position.warehouse">
    <div class="location-identity" :data-site="position.warehouse">
      <h2 class="detail-site-name">{{position.warehouse}}</h2>
      <span v-if="tenantType" class="detail-secondary">租户 · {{tenantType}}</span>
      <span v-else-if="forIssue" class="detail-secondary">{{position.place}}</span>
    </div>
    <span class="address-line detail-secondary"><LocationIcon aria-hidden="true"/><span data-address>{{position.address || '暂未登记地址'}}</span></span>
    <span class="detail-secondary">联系人：<span data-site-contact>{{contact?.name || '-'}}</span></span>
    <span class="detail-secondary">联系方式：<span data-site-phone>{{contact?.phone ? phoneText(contact.phone) : '-'}}</span></span>
  </div>
</template>

<style scoped>
.site-address {
  display:grid;
  grid-template-columns:fit-content(28%) minmax(0,1fr) max-content max-content;
  align-items:start;
  gap:var(--td-comp-margin-xs) var(--td-comp-margin-xl);
  white-space:normal;
  overflow-wrap:anywhere;
}
.location-identity {
  display:flex;
  align-items:baseline;
  flex-wrap:wrap;
  gap:var(--td-comp-margin-xs) var(--td-comp-margin-m);
}
.detail-site-name { margin:0; font:var(--td-font-title-medium); }
.site-address>.detail-secondary { padding-block-start:var(--td-comp-paddingTB-xxs); }
.address-line { display:flex; gap:var(--td-comp-margin-xs); align-items:flex-start; }
.address-line svg { flex:none; font-size:var(--td-font-size-body-medium); margin-block-start:3px; }
.address-line [data-address] { max-width:32em; }
@container (max-width:800px) {
  .site-address { grid-template-columns:fit-content(40%) minmax(0,1fr); column-gap:var(--td-comp-margin-l); }
  .location-identity { min-width:7em; }
}
@container (max-width:460px) {
  .site-address { grid-template-columns:fit-content(42%) minmax(0,1fr); }
  .location-identity, .address-line { grid-column:1/-1; }
}
.issue-address {
  width:100%; grid-template-columns:auto minmax(0,1fr);
  padding-block-start:var(--td-comp-paddingTB-xs);
}
.issue-address .location-identity, .issue-address .address-line { grid-column:1/-1; }
.issue-address .detail-site-name { font:var(--td-font-body-medium); }
.issue-address>.detail-secondary { padding-block-start:0; }
</style>
