<script setup lang="ts">
import { computed, reactive, ref, watchEffect } from 'vue'
import { Textarea as TTextarea } from 'tdesign-vue-next'
import { ErrorTriangleFilledIcon } from 'tdesign-icons-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import { formConfirmation, operationConfirmation } from '@/components/foundation/actions/confirmation'
import { fieldFeedback } from '@/utils/formValidation'
import { rejectFormSubmission } from '@/utils/submitValidation'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import { count, external, own, preview, save, unheld,
  type Change, type Operation, type Request, type Sku } from './stock'
import type { Position } from './detail'
import { countedQuantity, guardQuantity, positiveQuantity } from './positiveQuantity'
import LocationAddress from './LocationAddress.vue'
import PurchaseStatus from './PurchaseStatus.vue'
import SiteComposition from './SiteComposition.vue'
import Product from './Product.vue'

const props=defineProps<{p:Sku; action:Exclude<Operation,'入库'>; position:Position}>()
const emit=defineEmits<{close:[];done:[p:Sku,change:Change]}>()
const conversion=props.action==='购买变更'
const stocktake=props.action==='盘点'
const confirmation=conversion?formConfirmation('edit'):operationConfirmation(props.action)
const label=conversion?'变更数量':stocktake?'实盘数量':'出库数量'
const quantityPattern=stocktake?countedQuantity:positiveQuantity
const form=ref<InstanceType<typeof AdminFormDialog>>()
const fields=reactive({provider:'',quantity:'',note:''})
const source=props.p.bins[Number(props.position.key)]
const target=source.stockType===own ? external : own
const needsProvider=conversion && target===external
const attempted=ref(false)
const error=computed(()=>{
  if(!fields.quantity) return attempted.value?controlPlaceholder(label):''
  const n=Number(fields.quantity)
  const valid=conversion ? /^\d+$/.test(fields.quantity) : quantityPattern.test(fields.quantity)
  if (stocktake) {
    if (!valid || !Number.isSafeInteger(n)) return '请输入非负整数'
    if (!Number.isSafeInteger(count(props.p)-source.quantity+n)) return '实盘数量过大'
    return ''
  }
  if (!conversion && valid && n>unheld(source)) return '超过可出库数量'
  if(!valid || !Number.isSafeInteger(n) || n<1) return '请输入大于 0 的整数'
  if(conversion && n>unheld(source)) {
    const held=source.locked?'已锁定 '+source.locked+' '+props.p.unit+'，':''
    return held+'本次最多可变更 '+unheld(source)+' '+props.p.unit+'，请减少数量'
  }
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
const request=computed<Request|null>(()=>{
  if(error.value || !fields.quantity || (needsProvider&&!fields.provider)) return null
  return {action:props.action,source,amount:Number(fields.quantity),toProvider:fields.provider}
})
const conversionPreview=computed(()=>conversion && request.value ? preview(props.p,request.value) : null)
let saved=false
function confirm(){
  if(saved) return
  attempted.value=true
  if(!request.value) return rejectFormSubmission(form.value)
  const change=save(props.p,request.value,fields.note)
  if(!change) return rejectFormSubmission(form.value)
  saved=true
  emit('done',props.p,change)
}
</script>

<template>
  <AdminFormDialog ref="form" :visible="true" :header="action" :data="fields" :confirm-function="conversion?'save':'submit'"
    :confirmation="confirmation" :confirm-btn="{disabled:!!error && !!fields.quantity}"
    width="min(658px,94vw)" :label-width="96"
    :dialog-style="{maxHeight:'calc(100vh - 48px)',display:'flex',flexDirection:'column'}"
    close-on-overlay-click dialog-class-name="stock-dialog stock-operation" @confirm="confirm" @close="emit('close')">
    <div class="form-product" :class="{'issue-product':!conversion}"><Product :p="p" details/></div>
    <t-form-item label="存储地点">
      <LocationAddress :position="position" for-issue/>
    </t-form-item>
    <t-form-item :label="conversion?'当前库存':stocktake?'账面库存':'出库库存'">
      <div class="issue-balance" :data-issue-source="action==='出库'?'':undefined"
        :data-stocktake-source="stocktake?'':undefined" :data-conversion-source="conversion?'':undefined">
        <SiteComposition :position="position"/>
        <div class="issue-counts">
          <span><span class="detail-secondary">总库存</span> {{position.total}}</span>
          <span><span class="detail-secondary">锁定库存</span> {{position.locked}}</span>
          <span><span class="detail-secondary">可售库存</span> {{position.available}}</span>
        </div>
      </div>
    </t-form-item>
    <t-form-item v-if="conversion&&!needsProvider" label="变更为">
      <t-space align="center"><PurchaseStatus data-target :type="target"/><span class="field-hint">仍存放在{{source.warehouse}}</span></t-space>
    </t-form-item>
    <t-form-item v-if="needsProvider" label="变更为" name="provider" required-mark
      v-bind="fieldFeedback(attempted&&!fields.provider,'请选择供货方','仅登记对方已预留、装点猫可独立调配的数量')">
      <div class="target-provider">
        <PurchaseStatus data-target :type="target"/>
        <t-select v-model="fields.provider" placeholder="请选择供货方" clearable
          :options="p.providers.map(name=>({value:name,label:name}))"/>
      </div>
    </t-form-item>
    <t-form-item :label="label" name="quantity" required-mark v-bind="fieldFeedback(error,error)">
      <t-input v-if="conversion" v-model="fields.quantity" :suffix="p.unit" :placeholder="controlPlaceholder(label)"
        :status="error?'error':undefined" :aria-label="label" :input-props="{inputmode:'numeric'}" clearable/>
      <div v-else class="issue-quantity" @input.capture="guardQuantity($event,fields.quantity,quantityPattern)">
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
      <t-input v-if="conversion" v-model="fields.note" placeholder="请输入备注（选填）" clearable/>
      <TTextarea v-else v-model="fields.note" :maxlength="200" :autosize="{}" placeholder="请输入备注"/>
    </t-form-item>
    <template v-if="conversionPreview" #after>
      <div class="stock-effect" aria-live="polite">
        <div class="effect-rows">
          <div class="change-line" v-for="part in conversionPreview.changes" :key="part.stockType">
            <span><PurchaseStatus :type="part.stockType"/><span class="field-hint" v-if="part.provider"> · {{part.provider}}</span></span>
            <span class="change-numbers" data-preview>
              <span>{{part.before}}</span><t-icon name="arrow-right" aria-label="变为"/><strong>{{part.after}}</strong>
            </span>
          </div>
        </div>
        <div class="effect-site">
          <span>{{conversionPreview.warehouse}}</span>
          <strong>该规格总库存 {{conversionPreview.totalAfter}}，数量不变</strong>
        </div>
      </div>
    </template>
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
