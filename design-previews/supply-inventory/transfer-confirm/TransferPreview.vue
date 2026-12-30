<script setup lang="ts">
import AllocationDialog from '../list-transfer-multi/AllocationDialog.vue'
import { useDraft } from '../list-transfer-multi/draft'
import { own, type Sku } from '../simple/stock'
import { ownSites, lookup, providerKey } from '../receipt/locations'
import { allocationList, groups as sampleGroups } from '../transfer-options/confirm/summary'
import Picker from '../transfer-options/picker/Picker.vue'
import TabbedReview from './Review.vue'
import IncomingReview from './IncomingReview.vue'

// Keep the selected dialogs and their bookmarks exclusive to the complete design.
const bySource = import.meta.env.INCOMING_REVIEW
const integrated = import.meta.env.COMPLETE_INVENTORY && !import.meta.env.CONFIRM_PREVIEW
const reviewWidth = integrated ? 'min('+allocationList.width+'px, 94vw)' : bySource ? 'min(800px,94vw)' : undefined

const props=defineProps<{product:Sku;example:boolean}>()
const sample = new URLSearchParams(location.search).get('sample')
const exampleTable = props.example && props.product.id==='C100826'
const showIncomingExample = exampleTable &&
  (sample==='confirm-incoming' || (import.meta.env.CONFIRM_PREVIEW && sample===null))
const showExchange = exampleTable && import.meta.env.INCOMING_REVIEW && sample==='confirm-exchange'
const showSelected = integrated && exampleTable && sample==='confirm-01'
const showPicker = integrated && exampleTable && sample==='picker-05'
const draft = useDraft(props.product, props.example && !showIncomingExample && !showExchange && !showSelected && !showPicker)

function send(from:string,site:string,paid:number,unpaid=0,supplier?:string) {
  draft.origin=from
  draft.openTarget()
  const place=site in ownSites.装点猫仓库?'装点猫仓库':'装点猫门店'
  const org=supplier && lookup(providerKey('供应商',supplier))
  const id=draft.destination(org
    ? {place:'供应商',site,organisation:org.key,address:org.sites[site]}
    : {place,site,organisation:'',address:ownSites[place][site]})
  const drop=draft.drops.find(d=>d.id===id)!
  for(const line of draft.current.lines) {
    const n=line.stockType===own?paid:unpaid
    if(n) draft.setAmount(drop,line,String(n))
  }
}
if (showPicker) {
  draft.openTarget()
} else if (showSelected) {
  // Only the explicit bookmark seeds the sample. Reopening the review reads the edited draft.
  for(const group of sampleGroups) {
    for(const {storage,amount} of group.receivers) send(group.storage.site,storage.site,amount,0,storage.supplier)
  }
  draft.origin=sampleGroups[0].storage.site
  draft.review()
} else if (showExchange) {
  send('装点猫中心仓','泉州旗舰店',1)
  send('泉州旗舰店','装点猫中心仓',1)
  draft.review()
} else if (showIncomingExample) {
  send('装点猫中心仓','厦门周转仓',3)
  send('装点猫中心仓','泉州旗舰店',1)
  send('装点猫中心仓','厦门湖里店',1)
  send('泉州旗舰店','装点猫中心仓',2)
  send('福建石材厂仓库','厦门周转仓',2,5)
  send('福建石材厂仓库','装点猫中心仓',2,10)
  draft.origin='装点猫中心仓'
  draft.review()
}
</script>

<template>
  <AllocationDialog v-bind="props" :draft="draft" :review-width="reviewWidth">
    <template v-if="integrated" #target="{finish}">
      <Picker :product="product" :allocation="draft" @close="finish"/>
    </template>
    <template #review>
      <IncomingReview v-if="bySource" :allocation-list="integrated"/>
      <TabbedReview v-else/>
    </template>
  </AllocationDialog>
</template>
