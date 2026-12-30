<script setup lang="ts">
import { computed, ref, watch, inject } from 'vue'
import { Textarea as TTextarea } from 'tdesign-vue-next'
import { ArrowRightIcon, ErrorTriangleFilledIcon } from 'tdesign-icons-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import { guardPositivePaste, guardQuantity, positiveQuantity } from './positiveQuantity'
import { fieldFeedback } from '@/utils/formValidation'
import { rejectFormSubmission } from '@/utils/submitValidation'
import Product from './Product.vue'
import { inventoryKey, type Sku } from './stock'
import OrganisationSelect from './OrganisationSelect.vue'
import { useDirectory, purchaseStates, type ReceiptDraft, type Receipt } from './locations'

type ReceiptFields = 'purchase' | 'provider' | 'quantity' | 'note'
const {lookup}=useDirectory()
const { saving } = inject(inventoryKey)!
const props=defineProps<{
  product:Sku; total:number; draft:Pick<ReceiptDraft,ReceiptFields>
  siteErrors?:Partial<Record<keyof ReceiptDraft,string>>; inline?:boolean; closeOnOverlayClick?:boolean
}>()
const emit=defineEmits<{close:[];save:[receipt:Pick<Receipt,ReceiptFields>]}>()
const draft=props.draft
const form=ref<InstanceType<typeof AdminFormDialog>>()
const attempted=ref(false)
const notPurchased=computed(()=>draft.purchase==='未购买')
const provider=computed(()=>notPurchased.value?lookup(draft.provider):undefined)
watch(()=>draft.purchase,()=>{ draft.provider='' })
const amount=computed(()=>Number(draft.quantity))
const validInteger=computed(()=>positiveQuantity.test(String(draft.quantity)))
const validAmount=computed(()=>validInteger.value && Number.isSafeInteger(amount.value) && props.total+amount.value<=2147483647)
const showAmountError=computed(()=>!validAmount.value && (attempted.value || draft.quantity!==undefined && draft.quantity!==''))

const errors=computed(()=>{
  const e={...props.siteErrors}
  if(!draft.purchase) e.purchase='请选择购买状态'
  if(notPurchased.value&&!provider.value) e.provider='请选择供货方'
  if(!validAmount.value) {
    e.quantity=draft.quantity===undefined || draft.quantity==='' ? '请输入入库数量'
      :validInteger.value?'数量过大，请核对后再填写':'请输入大于 0 的整数'
  }
  return e
})
function feedback(field:keyof ReceiptDraft){
  const message=(attempted.value || (field==='quantity'&&showAmountError.value))?errors.value[field]:''
  return fieldFeedback(message,message||'')
}
function confirm(){
  attempted.value=true
  const {purchase,note}=draft
  if(Object.keys(errors.value).length || !purchase) return rejectFormSubmission(form.value)
  emit('save',{purchase,provider:provider.value?.key??'',quantity:amount.value,note:note.trim()})
}
</script>

<template>
  <AdminFormDialog ref="form" :visible="true" header="入库" :data="draft" confirm-function="save" :confirm-btn="{loading:saving}"
    :confirmation="{kind:'form',mode:'edit'}" :close-on-overlay-click="props.closeOnOverlayClick"
    :dialog-style="{maxHeight:'calc(100vh - 48px - var(--td-comp-margin-xs))',display:'flex',flexDirection:'column'}"
    width="min(684px, 94vw)" form-layout="custom" :label-width="120"
    dialog-class-name="inventory-dialog receipt-dialog" @confirm="confirm" @close="emit('close')">
    <div class="receipt-product">
      <Product :p="product" details/>
      <div class="receipt-total" aria-live="polite">
        <span class="total-label">{{validAmount?'入库前后总库存':'当前总库存'}}</span>
        <div>
          <span data-before>{{total}}</span>
          <template v-if="validAmount">
            <ArrowRightIcon aria-label="变为"/>
            <span data-after>{{total+amount}}</span>
          </template>
          <span>{{product.unit}}</span>
        </div>
      </div>
    </div>

    <slot name="location"/>
    <t-form-item label="装点猫购买" name="purchase" required-mark v-bind="feedback('purchase')">
      <div class="receipt-purchase">
        <t-radio-group v-model="draft.purchase" aria-label="装点猫购买" data-purchase
          :aria-describedby="notPurchased?'purchase-warning':undefined">
          <t-radio v-for="v in purchaseStates" :key="v" :value="v">{{v}}</t-radio>
        </t-radio-group>
        <div v-if="notPurchased" id="purchase-warning" class="receipt-warning" role="alert">
          <ErrorTriangleFilledIcon aria-hidden="true"/>
          <span>装点猫尚未购买这批商品。请务必确认供货方已将本次入库的商品单独预留给装点猫，不再销售给其他客户，否则可能导致可售库存虚高。</span>
        </div>
      </div>
    </t-form-item>
    <t-form-item v-if="notPurchased" label="供货方" name="provider" required-mark v-bind="feedback('provider')">
      <OrganisationSelect title="供货方" data-provider v-model="draft.provider"/>
    </t-form-item>
    <slot name="pickers" :feedback="feedback"/>
    <div class="receipt-end" :class="{inline}">
      <div>
        <t-form-item label="入库数量" name="quantity" required-mark v-bind="feedback('quantity')">
          <div class="receipt-quantity" @input.capture="guardQuantity($event, String(draft.quantity ?? ''))"
            @paste.capture="guardPositivePaste">
            <t-input v-model="draft.quantity" :input-props="{inputmode:'numeric'}" clearable placeholder="请输入入库数量"
              :status="showAmountError?'error':undefined"/>
          </div>
        </t-form-item>
      </div>
      <div>
        <t-form-item class="receipt-note" label="备注" name="note" :label-width="inline?68:120">
          <TTextarea v-model="draft.note" :maxlength="200" :autosize="{}" placeholder="请输入备注"/>
        </t-form-item>
      </div>
    </div>
  </AdminFormDialog>
</template>

<style scoped>
.receipt-product, .receipt-total > div { display:flex; align-items:center; }
.receipt-product {
  justify-content:space-between; gap:var(--td-comp-margin-l);
  border-bottom:1px solid var(--td-component-stroke);
  padding-bottom:var(--td-comp-paddingTB-xl); margin-bottom:var(--td-comp-margin-xxl);
}
.receipt-note { margin-bottom:0; }
.receipt-quantity { width:100%; }
.receipt-end { display:grid; grid-template-columns:minmax(0,1fr); column-gap:var(--td-comp-margin-xxl); }
.receipt-end.inline { grid-template-columns:repeat(2,minmax(0,1fr)); }
.total-label { color:var(--td-text-color-secondary); font:var(--td-font-body-small); }
.receipt-total [data-after] { color:var(--td-brand-color); }
.receipt-total { text-align:right; white-space:nowrap; font-variant-numeric:tabular-nums; }
.receipt-total > div { justify-content:flex-end; gap:var(--td-comp-margin-xs); margin-top:var(--td-comp-margin-xs); }
.receipt-total [data-before], .receipt-total [data-after] { font:var(--td-font-title-medium); }
.receipt-total svg { color:var(--td-text-color-secondary); }
.receipt-purchase { width:100%; }
.receipt-purchase [data-purchase] { min-height:var(--td-comp-size-m); align-items:center; }
.receipt-warning {
  display:flex; align-items:flex-start; gap:var(--td-comp-margin-s); margin-top:var(--td-comp-margin-xs);
  color:var(--td-warning-color-6);
}
.receipt-warning span { font:var(--td-font-body-small); }
.receipt-warning svg { flex:none; margin-top:var(--td-comp-margin-xs); color:var(--td-warning-color); }
@media(max-height:818px) {
  .receipt-product { padding-bottom:var(--td-comp-paddingTB-m); margin-bottom:var(--td-comp-margin-m); }
}
@media(max-height:740px) {
  .receipt-product { padding-bottom:0; border-bottom:0; margin-bottom:var(--td-comp-margin-s); }
}
</style>
