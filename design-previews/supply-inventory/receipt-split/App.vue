<script setup lang="ts">
import { ref } from 'vue'
import { listExamples } from '../simple/listData'
import { ensureSite, saveReceipts, type Inbound } from '../simple/receive'
import { count } from '../simple/stock'
import { organisations, ownSites } from '../receipt/locations'
import ReceiptDialog from './ReceiptDialog.vue'

const sample = location.hash.slice(1).split('/')[1] || 'mixed'
const sku = listExamples().find(item => item.id === (sample === 'first' ? 'C100887' : 'C100826'))!

// The optional long list uses the same address book. Keep the comparison sample unchanged.
if (sample === 'many') {
  for (const org of organisations) {
    for (const [site, address] of Object.entries(org.sites)) {
      const warehouse = ensureSite(sku, { place: '供应商', organisation: org.key, site, address })
      const bin = sku.bins.find(item => item.warehouse === warehouse && !item.provider)!
      if (!bin.quantity) bin.quantity = 1 + sku.warehouses.indexOf(warehouse) % 8
    }
  }
  const site = '厦门湖里店'
  const store = ensureSite(sku, {place: '装点猫门店', site, organisation: '', address: ownSites.装点猫门店[site]})
  sku.bins.find(item => item.warehouse === store && !item.provider)!.quantity = 4
}
const product = ref(sku)
const open = ref(true)
const result = ref('')
const firstView = ref(true)
function save(entries: Inbound[]) {
  const before = count(product.value)
  if (!saveReceipts(product.value, entries)) return
  const after = count(product.value)
  result.value = '模拟入库 ' + (after - before) + ' ' + product.value.unit + '，总库存 ' + before + ' → ' + after
  open.value = false
}
function reopen() {
  firstView.value = false
  result.value = ''
  open.value = true
}
</script>

<template>
  <ReceiptDialog v-if="open" :product="product" :sample="firstView ? sample : 'blank'"
    @save="save" @close="open = false" />
  <div v-else class="receipt-closed">
    <span role="status">{{ result }}</span>
    <t-button @click="reopen">重新打开入库弹框</t-button>
  </div>
</template>
