<script setup lang="ts">
import { computed, inject, provide, reactive, ref } from 'vue'
import { Textarea as TTextarea } from 'tdesign-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import { formConfirmation } from '@/components/foundation/actions/confirmation'
import { fieldFeedback } from '@/utils/formValidation'
import { rejectFormSubmission } from '@/utils/submitValidation'
import LocationAddress from './LocationAddress.vue'
import SiteComposition from './SiteComposition.vue'
import PurchaseStatus from './PurchaseStatus.vue'
import Product from './Product.vue'
import { external, own, inventoryKey, type Sku } from './stock'
import { directoryKey } from './locations'
import StockCounts from './StockCounts.vue'
import ProviderField from './ProviderField.vue'
import type { Position } from './detail'
import { guardPositivePaste, guardQuantity, positiveQuantity } from './positiveQuantity'
import './purchase.css'

const props = defineProps<{ product: Sku; position: Position }>()
const emit = defineEmits<{ close: [] }>()
const { save, saving } = inject(inventoryKey)!
const { product, position } = props
provide(directoryKey, product.directory)
const { lookup } = product.directory
const toUnpaid = position.stockType === own
const target = toUnpaid ? external : own
const form = ref<InstanceType<typeof AdminFormDialog>>()
const fields = reactive({ provider: '', quantity: '', note: '' })
const attempted = ref(false)
const providerMissing = computed(() => toUnpaid && !lookup(fields.provider))
const providerInvalid = computed(() => attempted.value && providerMissing.value)
const amount = computed(() => Number(fields.quantity))
const error = computed(() => {
  if (!fields.quantity) return attempted.value ? '请输入变更数量' : ''
  if (!positiveQuantity.test(fields.quantity) || !Number.isSafeInteger(amount.value) || amount.value < 1)
    return '请输入大于 0 的整数'
  return amount.value > position.total ? '本次最多可变更 ' + position.total : ''
})
const ready = computed(() => !providerMissing.value && !!fields.quantity && !error.value)

async function confirm() {
  if (saving.value) return
  attempted.value = true
  if (!ready.value) return rejectFormSubmission(form.value)
  const source = product.bins[Number(position.key)]
  if (await save(product, '购买变更', [{
    balanceId: source.id, quantity: amount.value, note: fields.note.trim(),
    providerKey: toUnpaid ? fields.provider : '',
  }])) emit('close')
}
</script>

<template>
  <AdminFormDialog ref="form" :visible="true" header="购买变更" :data="fields"
    width="min(668px, 94vw)" :label-width="96"
    :dialog-style="{ maxHeight: 'calc(100dvh - 112px)', display: 'flex', flexDirection: 'column' }"
    dialog-class-name="inventory-dialog stock-dialog purchase-dialog" confirm-function="save"
    :confirmation="formConfirmation('edit')" :confirm-btn="{ loading: saving, disabled: !!fields.quantity && !!error }"
    close-on-overlay-click @confirm="confirm" @close="emit('close')">

    <div class="purchase-view">
      <header class="item-summary issue-product"><Product :p="product" details/></header>
      <section class="place-row" aria-label="存储地点">
        <span class="row-caption">存储地点</span>
        <LocationAddress for-issue :position="position"/>
      </section>
      <section class="balance-strip" aria-label="当前库存">
        <div class="balance-state">
          <span class="subtle">当前购买状态</span>
          <SiteComposition :position="position"/>
        </div>
        <StockCounts :position="position"/>
      </section>
      <section class="edit-fields" aria-label="本次变更">
        <t-form-item label="变更为">
          <PurchaseStatus :type="target"/>
        </t-form-item>
        <ProviderField v-if="toUnpaid" v-model="fields.provider" :invalid="providerInvalid"/>
        <t-form-item label="变更数量" name="quantity" required-mark v-bind="fieldFeedback(error, error)">
          <div class="purchase-quantity" @input.capture="guardQuantity($event, fields.quantity)" @paste.capture="guardPositivePaste">
            <t-input v-model="fields.quantity" clearable placeholder="请输入变更数量"
              aria-label="变更数量" :input-props="{ inputmode: 'numeric' }" :status="error ? 'error' : undefined">
              <template #suffix><span class="limit detail-secondary">/{{ position.total }}（可变更数）</span></template>
            </t-input>
          </div>
        </t-form-item>
        <t-form-item label="备注" name="note">
          <TTextarea v-model="fields.note" :maxlength="200" :autosize="{}" placeholder="请输入备注" aria-label="备注"/>
        </t-form-item>
      </section>
    </div>
  </AdminFormDialog>
</template>
