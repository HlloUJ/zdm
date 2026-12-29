<script setup lang="ts">
import { computed, inject, provide, reactive, ref, watchEffect } from 'vue'
import { Textarea as TTextarea } from 'tdesign-vue-next'
import { ErrorTriangleFilledIcon } from 'tdesign-icons-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import { operationConfirmation } from '@/components/foundation/actions/confirmation'
import { fieldFeedback } from '@/utils/formValidation'
import { rejectFormSubmission } from '@/utils/submitValidation'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import { count, unheld, inventoryKey, type Operation, type Sku } from './stock'
import type { Position } from './detail'
import { countedQuantity, guardQuantity, positiveQuantity } from './positiveQuantity'
import { directoryKey } from './locations'
import LocationAddress from './LocationAddress.vue'
import SiteComposition from './SiteComposition.vue'
import Product from './Product.vue'

const props=defineProps<{p:Sku; action:Exclude<Operation,'入库'|'购买变更'>; position:Position}>()
provide(directoryKey, props.p.directory)
const emit=defineEmits<{close:[]}>()
const {save,saving}=inject(inventoryKey)!
const stocktake=props.action==='盘点'
const confirmation=operationConfirmation(props.action)
const label=stocktake?'实盘数量':'出库数量'
const quantityPattern=stocktake?countedQuantity:positiveQuantity
const form=ref<InstanceType<typeof AdminFormDialog>>()
const fields=reactive({quantity:'',note:''})
const source=props.p.bins[Number(props.position.key)]
const attempted=ref(false)
const error=computed(()=>{
  if(!fields.quantity) return attempted.value?controlPlaceholder(label):''
  const n=Number(fields.quantity)
  const valid=quantityPattern.test(fields.quantity)
  if (stocktake) {
    if (!valid || !Number.isSafeInteger(n)) return '请输入非负整数'
    if (!Number.isSafeInteger(count(props.p)-source.quantity+n)) return '实盘数量过大'
    return ''
  }
  if (valid && n>unheld(source)) return '超过可出库数量'
  if(!valid || !Number.isSafeInteger(n) || n<1) return '请输入大于 0 的整数'
  return ''
})
const shortage=computed(()=>stocktake && fields.quantity && !error.value
  ? Math.max(0,source.locked-Number(fields.quantity)) : 0)
// TDesign exposes the native field through inputRef. Fallthrough attributes go to its wrapper.
const issueInput=ref<{inputRef:HTMLInputElement}>()
watchEffect(()=>{
  const input=issueInput.value?.inputRef
  if (!input) return
  input.inputMode='numeric'
  input.setAttribute('aria-label',label)
  const description=stocktake?'count-difference':'issue-limit'
  input.setAttribute('aria-describedby',shortage.value?description+' count-shortage':description)
})
const countFeedback=computed(()=>{
  if (error.value) return {text:''}
  if (!fields.quantity) return {text:source.locked?'含锁定库存':''}
  const difference=Number(fields.quantity)-source.quantity
  if (difference>0) return {text:'盘盈 '+difference,tone:'count-gain'}
  if (difference<0) return {text:'盘亏 '+(-difference),tone:'count-loss'}
  return {text:'账实相符'}
})
async function confirm(){
  if(saving.value) return
  attempted.value=true
  if(error.value || !fields.quantity) return rejectFormSubmission(form.value)
  if(await save(props.p,props.action,[{balanceId:source.id,quantity:Number(fields.quantity),note:fields.note.trim()}])) emit('close')
}
</script>

<template>
  <AdminFormDialog ref="form" :visible="true" :header="action" :data="fields" confirm-function="submit"
    :confirmation="confirmation" :confirm-btn="{disabled:!!error && !!fields.quantity,loading:saving}"
    width="min(658px,94vw)" :label-width="96"
    :dialog-style="{maxHeight:'calc(100vh - 48px)',display:'flex',flexDirection:'column'}"
    close-on-overlay-click dialog-class-name="inventory-dialog stock-dialog stock-operation" @confirm="confirm" @close="emit('close')">
    <div class="form-product issue-product"><Product :p="p" details/></div>
    <t-form-item label="存储地点">
      <LocationAddress :position="position" for-issue/>
    </t-form-item>
    <t-form-item :label="stocktake?'账面库存':'出库库存'">
      <div class="issue-balance" :data-issue-source="action==='出库'?'':undefined"
        :data-stocktake-source="stocktake?'':undefined">
        <SiteComposition :position="position"/>
        <div class="issue-counts">
          <span><span class="detail-secondary">总库存</span> {{position.total}}</span>
          <span><span class="detail-secondary">锁定库存</span> {{position.locked}}</span>
          <span><span class="detail-secondary">可售库存</span> {{position.available}}</span>
        </div>
      </div>
    </t-form-item>
    <t-form-item :label="label" name="quantity" required-mark v-bind="fieldFeedback(error,error)">
      <div class="issue-quantity" @input.capture="guardQuantity($event,fields.quantity,quantityPattern)">
        <t-input ref="issueInput" v-model="fields.quantity" :placeholder="controlPlaceholder(label)" clearable
          :status="error?'error':undefined">
          <template #suffix>
            <span v-if="stocktake" id="count-difference" class="detail-secondary" aria-live="polite"
              :class="countFeedback.tone">{{countFeedback.text}}</span>
            <span v-else id="issue-limit" class="detail-secondary">/{{unheld(source)}}（可出库数）</span>
          </template>
        </t-input>
        <div v-if="shortage" id="count-shortage" class="stocktake-warning" role="alert">
          <ErrorTriangleFilledIcon aria-hidden="true"/>
          <span>实盘数量低于锁定库存，订单还缺 {{shortage}} {{p.unit}}。盘点后仍锁定 {{source.locked}} {{p.unit}}，请及时补货。</span>
        </div>
      </div>
    </t-form-item>
    <t-form-item label="备注" name="note">
      <TTextarea v-model="fields.note" :maxlength="200" :autosize="{}" placeholder="请输入备注"/>
    </t-form-item>
  </AdminFormDialog>
</template>

<style scoped>
.issue-balance, .issue-counts {
  display:flex; align-items:center; flex-wrap:wrap;
  gap:var(--td-comp-margin-xs) var(--td-comp-margin-xl);
}
.issue-balance { width:100%; justify-content:space-between; }
.issue-counts>span, #issue-limit, #count-difference { white-space:nowrap; font-variant-numeric:tabular-nums; }
.count-gain { color:var(--td-success-color-active); }
.count-loss { color:var(--td-warning-color-active); }
.issue-quantity { width:100%; min-width:0; }
.stocktake-warning {
  display:flex; align-items:flex-start; gap:5px; margin-top:8px;
  color:var(--td-text-color-secondary); font:var(--td-font-body-small);
}
.stocktake-warning svg { flex:none; color:var(--td-warning-color); font-size:16px; }
.target-provider { display:flex; align-items:center; gap:var(--td-comp-margin-l); width:100%; }
.stock-operation .change-numbers strong { min-width:2.5em; }
@media(max-height:880px) {
  .stock-operation .form-product { margin-bottom:14px; padding-bottom:14px; }
  .stock-operation .stock-effect { padding-block:10px; }
  .stock-operation .effect-site { margin-top:6px; padding-top:6px; }
}
</style>
