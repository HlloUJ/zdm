<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { Cascader as TCascader } from 'tdesign-vue-next'
import { LocationIcon } from 'tdesign-icons-vue-next'
import { AdminConfirmDialog, AdminFormDialog, adminFeedback } from '@/components/foundation'
import type { Confirmation } from '@/components/foundation/actions/confirmation'
import { chinaRegionKeys, chinaRegionOptions } from '@/utils/chinaRegions'
import { fieldFeedback } from '@/utils/formValidation'
import { rejectFormSubmission } from '@/utils/submitValidation'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import OrganisationSelect from '../receipt/OrganisationSelect.vue'
import { places } from '../receipt/locations'
import { count, type Sku } from './stock'
import type { Position } from './detail'
import { transferLimit, transferPreview, transferStock } from './transfer'
import { useTransferLocation } from './transferLocation'
import SiteComposition from './SiteComposition.vue'
import Product from './Product.vue'

const props=defineProps<{product:Sku;source:Position}>()
const emit=defineEmits<{close:[]}>()
const {draft,partner,custodian,siteTitle,manual,knownAddress,options,destination,errors:locationErrors}
  =useTransferLocation(props.product,props.source)
const form=ref<InstanceType<typeof AdminFormDialog>>()
const attempted=ref(false)
const confirming=ref(false)
// Navigation and operation captions are registered by the offline entry point.
const reviewAction:Confirmation={kind:'navigation',action:'review-transfer' as Extract<Confirmation,{kind:'navigation'}>['action']}
const limit=computed(()=>transferLimit(props.product,props.source))
const amount=computed(()=>Number(draft.quantity))
const positive=/^[1-9]\d*$/
const errors=computed(()=>{
  const result={...locationErrors.value}
  if (!draft.quantity) result.quantity='请输入调拨数量'
  else if (!positive.test(draft.quantity)) result.quantity='请输入大于 0 的整数'
  else if (!Number.isSafeInteger(amount.value) || amount.value>limit.value)
    result.quantity='所选明细最多可调拨 '+limit.value+' '+props.product.unit+'，请减少数量'
  return result
})
const result=computed(()=>{
  if (Object.keys(errors.value).length || !destination.value) return
  return transferPreview(props.product,props.source,destination.value,amount.value)
})
function feedback(field:keyof typeof draft) {
  const message=attempted.value && errors.value[field]
  return fieldFeedback(!!message,message||'')
}
// Reject an invalid edit as a whole. Pasting -2 or 1.5 must never turn into 2 or 15.
function guardQuantity(event:Event) {
  const input=event.target
  if (!(input instanceof HTMLInputElement) || !input.value || positive.test(input.value)) return
  input.value=draft.quantity
}
function review() {
  attempted.value=true
  if (!result.value) {
    rejectFormSubmission(form.value)
    return
  }
  confirming.value=true
}
let saved=false
async function complete() {
  if (saved || !confirming.value) return
  const target=destination.value
  if (!target || !result.value || !transferStock(props.product,props.source,target,amount.value)) {
    confirming.value=false
    await nextTick()
    rejectFormSubmission(form.value)
    return
  }
  saved=true
  emit('close')
  adminFeedback.success(props.product.name+'调拨成功，共 '+amount.value+' '+props.product.unit)
}
</script>

<template>
  <AdminFormDialog v-if="!confirming" ref="form" visible header="调拨库存" :data="draft"
    confirm-function="next" :confirmation="reviewAction" width="min(684px,94vw)"
    form-layout="custom" :label-width="100" dialog-class-name="stock-dialog transfer-preview"
    :dialog-style="{maxHeight:'calc(100vh - 48px)',display:'flex',flexDirection:'column'}"
    :close-on-overlay-click="false" @close="emit('close')" @confirm="review">
    <div class="form-product"><Product :p="product" details/></div>
    <t-form-item label="调出地点">
      <div data-transfer-from>{{source.warehouse}}
        <div v-if="source.site==='其他'" class="transfer-address"><LocationIcon/>{{source.address}}</div>
      </div>
    </t-form-item>
    <t-form-item label="调出库存">
      <div data-transfer-source><SiteComposition :position="source"/></div>
    </t-form-item>
    <t-form-item label="调入地点" name="place" required-mark v-bind="feedback('place')">
      <t-radio-group v-model="draft.place" aria-label="调入地点" data-place>
        <t-radio v-for="place in places" :key="place" :value="place">{{place}}</t-radio>
      </t-radio-group>
    </t-form-item>
    <t-form-item label="详细位置" name="site" required-mark v-bind="feedback('site')">
      <div class="transfer-field">
        <div class="transfer-pickers">
          <OrganisationSelect v-if="partner" title="存放单位" data-organisation v-model="draft.organisation"/>
          <t-select :key="draft.place+'-'+draft.organisation" v-model="draft.site" clearable filterable
            :disabled="!draft.place || (partner&&!custodian)" :options="options" data-site
            :placeholder="draft.place?controlPlaceholder(siteTitle,'select'):'请先选择调入地点'"/>
        </div>
        <div v-if="knownAddress" class="transfer-address" aria-live="polite" data-address>
          <LocationIcon/><span>{{knownAddress}}</span>
        </div>
      </div>
    </t-form-item>
    <template v-if="manual">
      <t-form-item label="省市区" name="regionCode" required-mark v-bind="feedback('regionCode')">
        <TCascader v-model="draft.regionCode" :options="chinaRegionOptions" :keys="chinaRegionKeys"
          clearable filterable placeholder="请选择省市区" data-region/>
      </t-form-item>
      <t-form-item label="详细地址" name="street" required-mark v-bind="feedback('street')">
        <t-input v-model="draft.street" clearable :maxlength="200" placeholder="请输入详细地址"/>
      </t-form-item>
    </template>
    <t-form-item label="调拨数量" name="quantity" required-mark v-bind="feedback('quantity')">
      <div class="transfer-field" @input.capture="guardQuantity">
        <t-input v-model="draft.quantity" placeholder="请输入调拨数量" clearable
          :status="feedback('quantity').status"
          :input-props="{inputmode:'numeric','aria-describedby':'transfer-limit'}">
          <template #suffix><span id="transfer-limit" class="detail-secondary">/{{limit}}（可调拨数）</span></template>
        </t-input>
      </div>
    </t-form-item>
    <template #after>
      <div v-if="result" class="stock-effect" aria-live="polite">
        <div class="effect-rows">
          <div class="change-line" v-for="line in result" :key="line.name">
            <span>{{line.name}}</span>
            <span class="change-numbers" data-preview>
              <span>{{line.before}}</span><t-icon name="arrow-right" aria-label="变为"/><strong>{{line.after}}</strong>
            </span>
          </div>
        </div>
        <div class="effect-site">该规格总库存 {{count(product)}}，数量不变</div>
      </div>
    </template>
  </AdminFormDialog>
  <AdminConfirmDialog v-else visible function="submit" action="调拨" object-type="库存"
    @close="confirming=false" @cancel="confirming=false" @confirm="complete">
    <div class="transfer-review" data-transfer-review>
      <Product :p="product" details/>
      <dl>
        <dt>调出地点</dt><dd>{{source.warehouse}}<div class="detail-secondary">{{source.address}}</div></dd>
        <dt>调入地点</dt><dd>{{result?.[1].name}}<div class="detail-secondary">{{destination?.address}}</div></dd>
        <dt>调出库存</dt><dd><SiteComposition :position="source"/></dd>
        <dt>调拨数量</dt><dd><strong>{{amount}} {{product.unit}}</strong></dd>
      </dl>
    </div>
  </AdminConfirmDialog>
</template>

<style scoped>
.transfer-field { width:100%; min-width:0; }
.transfer-pickers { display:grid; grid-auto-flow:column; grid-auto-columns:minmax(0,1fr); gap:var(--td-comp-margin-m); }
.transfer-address {
  display:flex; align-items:baseline; gap:var(--td-comp-margin-xs); margin-top:var(--td-comp-margin-xs);
  color:var(--td-text-color-secondary); font:var(--td-font-body-small); overflow-wrap:anywhere;
}
.transfer-address svg { align-self:flex-start; flex:none; margin-top:var(--td-comp-margin-xs); }
#transfer-limit { white-space:nowrap; font-variant-numeric:tabular-nums; }
.transfer-review dl {
  display:grid; grid-template-columns:max-content minmax(0,1fr); gap:var(--td-comp-margin-m) var(--td-comp-margin-xl);
  padding-top:var(--td-comp-paddingTB-l); margin:var(--td-comp-margin-l) 0 0; border-top:1px solid var(--td-component-stroke);
}
.transfer-review dd { margin:0; color:var(--td-text-color-primary); }
.transfer-review .sku-item strong { color:var(--td-text-color-primary); }
.transfer-review strong { font:var(--td-font-title-medium); }
</style>
