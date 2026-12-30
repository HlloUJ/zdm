<script setup lang="ts">
import { directoryKey } from './locations'
import { provide, reactive } from 'vue'
import ReceiptForm from './ReceiptForm.vue'
import { type ReceiptDraft } from './locations'
import LocationAddress from './LocationAddress.vue'
import { purchaseLabel } from './distribution'
import { count, type Sku } from './stock'
import type { Position } from './detail'
import type { LocationReceipt } from './receive'

const props=defineProps<{product:Sku;position:Position}>()
provide(directoryKey,props.product.directory)
const emit=defineEmits<{close:[];save:[receipt:LocationReceipt]}>()
const draft=reactive<Pick<ReceiptDraft,'purchase'|'provider'|'quantity'|'note'>>({
  purchase:purchaseLabel(props.position.stockType),
  provider:props.position.providerKey || '',
  quantity:undefined,
  note:'',
})
</script>

<template>
  <ReceiptForm :product="product" :total="count(product)" :draft="draft" close-on-overlay-click
    @save="emit('save',{...$event,warehouse:position.warehouse})" @close="emit('close')">
    <template #location>
      <t-form-item label="存储地点" data-receipt-location>
        <LocationAddress :position="position" for-issue/>
      </t-form-item>
    </template>
  </ReceiptForm>
</template>
