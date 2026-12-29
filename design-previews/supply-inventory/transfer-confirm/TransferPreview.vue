<script setup lang="ts">
import AllocationDialog from '../list-transfer-multi/AllocationDialog.vue'
import { useDraft } from '../list-transfer-multi/draft'
import { own, type Sku } from '../simple/stock'
import { ownSites } from '../receipt/locations'
import TabbedReview from './Review.vue'
import IncomingReview from './IncomingReview.vue'

const Review = import.meta.env.INCOMING_REVIEW ? IncomingReview : TabbedReview
const reviewWidth = import.meta.env.INCOMING_REVIEW ? 'min(1104px,94vw)' : undefined

const props=defineProps<{product:Sku;example:boolean}>()
const sample = new URLSearchParams(location.search).get('sample')
const exampleTable = props.example && props.product.id==='C100826'
const showIncomingExample = exampleTable &&
  (sample==='confirm-incoming' || (import.meta.env.CONFIRM_PREVIEW && sample===null))
const showExchange = exampleTable && import.meta.env.INCOMING_REVIEW && sample==='confirm-exchange'
const draft = useDraft(props.product, props.example && !showIncomingExample && !showExchange)

function send(from:string,site:string,paid:number,unpaid=0) {
  draft.origin=from
  draft.openTarget()
  const place=site in ownSites.装点猫仓库?'装点猫仓库':'装点猫门店'
  const id=draft.destination({place,site,organisation:'',address:ownSites[place][site]})
  const drop=draft.drops.find(d=>d.id===id)!
  for(const line of draft.current.lines) {
    const n=line.stockType===own?paid:unpaid
    if(n) draft.setAmount(drop,line,String(n))
  }
}
if (showExchange) {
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
    <template #review><Review/></template>
  </AllocationDialog>
</template>
