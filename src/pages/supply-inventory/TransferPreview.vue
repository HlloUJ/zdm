<script setup lang="ts">
import { computed, inject, provide, ref } from 'vue'
import { Cascader as TCascader, Textarea as TTextarea } from 'tdesign-vue-next'
import { LocationIcon } from 'tdesign-icons-vue-next'
import { AdminConfirmDialog, AdminFormDialog } from '@/components/foundation'
import { operationConfirmation } from '@/components/foundation/actions/confirmation'
import { chinaRegionKeys, chinaRegionOptions } from '@/utils/chinaRegions'
import { fieldFeedback } from '@/utils/formValidation'
import { rejectFormSubmission } from '@/utils/submitValidation'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import OrganisationSelect from './OrganisationSelect.vue'
import { directoryKey, places } from './locations'
import { inventoryKey, type Sku } from './stock'
import { siteFields } from './receive'
import type { Position } from './detail'
import { transferLimit, transferPreview } from './transfer'
import { useTransferLocation } from './transferLocation'
import { guardQuantity, positiveQuantity } from './positiveQuantity'
import SiteComposition from './SiteComposition.vue'
import Product from './Product.vue'

const props=defineProps<{product:Sku;source:Position}>()
provide(directoryKey, props.product.directory)
const emit=defineEmits<{close:[]}>()
const {draft,partner,custodian,siteTitle,manual,knownAddress,options,destination,errors:locationErrors}
  =useTransferLocation(props.product,props.source)
const form=ref<InstanceType<typeof AdminFormDialog>>()
const attempted=ref(false)
const confirming=ref(false)
const reviewAction=operationConfirmation('调拨')
const limit=computed(()=>transferLimit(props.product,props.source))
const amount=computed(()=>Number(draft.quantity))
const errors=computed(()=>{
  const result={...locationErrors.value}
  if (!draft.quantity) result.quantity='请输入调拨数量'
  else if (!positiveQuantity.test(draft.quantity)) result.quantity='请输入大于 0 的整数'
  else if (!Number.isSafeInteger(amount.value) || amount.value>limit.value)
    result.quantity='超过可调拨数量'
  return result
})
const invalidQuantity=computed(()=>!!draft.quantity && !!errors.value.quantity)
const result=computed(()=>{
  if (Object.keys(errors.value).length || !destination.value) return
  return transferPreview(props.product,props.source,destination.value,amount.value)
})
function feedback(field:keyof typeof draft) {
  const show=attempted.value || (field==='quantity' && invalidQuantity.value)
  const message=show && errors.value[field]
  return fieldFeedback(!!message,message||'')
}
function review() {
  if (invalidQuantity.value) return
  attempted.value=true
  if (!result.value) {
    rejectFormSubmission(form.value)
    return
  }
  confirming.value=true
}
const {save,saving}=inject(inventoryKey)!
async function complete() {
  const target=destination.value
  if (saving.value || !confirming.value || !target || !result.value) return
  const entry=props.product.bins[Number(props.source.key)]
  if(await save(props.product,'调拨',[{
    balanceId:entry.id, ...siteFields(props.product,target), quantity:amount.value,note:draft.note.trim(),
  }])) emit('close')
  else confirming.value=false
}
</script>

<template>
  <AdminFormDialog v-if="!confirming" ref="form" visible header="调拨库存" :data="draft"
    confirm-function="submit" :confirmation="reviewAction" width="min(684px,94vw)"
    form-layout="custom" dialog-class-name="inventory-dialog stock-dialog transfer-preview"
    :dialog-style="{maxHeight:'calc(100vh - 48px)',display:'flex',flexDirection:'column'}"
    :confirm-btn="{disabled:invalidQuantity}" close-on-overlay-click @close="emit('close')" @confirm="review">
    <div class="form-product"><Product :p="product" details/></div>
    <dl class="transfer-source">
      <dt>调出地点</dt>
      <dd data-transfer-from>{{source.warehouse}}
        <div v-if="source.site==='其他'" class="transfer-address"><LocationIcon/>{{source.address}}</div>
      </dd>
      <dt>调出库存</dt>
      <dd data-transfer-source><SiteComposition :position="source"/></dd>
    </dl>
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
      <div class="transfer-field" @input.capture="guardQuantity($event,draft.quantity)">
        <t-input v-model="draft.quantity" placeholder="请输入调拨数量" clearable
          :status="feedback('quantity').status"
          :input-props="{inputmode:'numeric','aria-describedby':'transfer-limit'}">
          <template #suffix><span id="transfer-limit" class="detail-secondary">/{{limit}}（可调拨数）</span></template>
        </t-input>
      </div>
    </t-form-item>
    <t-form-item label="备注" name="note">
      <TTextarea v-model="draft.note" :maxlength="200" :autosize="{}" placeholder="请输入备注"/>
    </t-form-item>
  </AdminFormDialog>
  <AdminConfirmDialog v-else visible close-on-overlay-click function="submit" action="调拨" object-type="库存"
    @close="confirming=false" @cancel="confirming=false" @confirm="complete">
    <div class="transfer-review" data-transfer-review>
      <Product :p="product" details/>
      <dl>
        <dt>调出地点</dt><dd>{{source.warehouse}}<div class="detail-secondary">{{source.address}}</div></dd>
        <dt>调入地点</dt><dd>{{result?.[1].name}}<div class="detail-secondary">{{destination?.address}}</div></dd>
        <dt>调出库存</dt><dd><SiteComposition :position="source"/></dd>
        <dt>调拨数量</dt><dd><strong>{{amount}}</strong></dd>
        <template v-if="draft.note.trim()">
          <dt>备注</dt><dd>{{draft.note.trim()}}</dd>
        </template>
      </dl>
    </div>
  </AdminConfirmDialog>
</template>

<style scoped>
/* Read-only source details use body lines, aligned with the editable rows. */
.transfer-source {
  display:grid; grid-template-columns:100px minmax(0,1fr);
  row-gap:var(--td-comp-margin-xxl); margin:0 0 var(--td-comp-margin-xxl);
  color:var(--td-text-color-primary);
}
.transfer-source dt { text-align:right; padding-inline-end:var(--td-comp-paddingLR-xl); }
.transfer-source dt::after { content:':'; margin:0 var(--td-comp-margin-xxs); }
.transfer-source dd { margin:0; overflow-wrap:anywhere; }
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
