<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { Cascader as TCascader, Textarea as TTextarea } from 'tdesign-vue-next'
import { LocationIcon, ArrowRightIcon, ErrorTriangleFilledIcon } from 'tdesign-icons-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import DecimalInput from '@/components/DecimalInput.vue'
import { chinaRegionKeys, chinaRegionOptions, getChinaRegionLabel } from '@/utils/chinaRegions'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import Product from '../simple/Product.vue'
import type { Sku } from '../simple/stock'
import type { Position } from '../simple/detail'
import type { Inbound, LocationReceipt } from '../simple/receive'
import ReceiptSites from '../simple/ReceiptSites.vue'
import { purchaseLabel } from '../simple/distribution'
import LocationAddress from '../simple/LocationAddress.vue'
import OrganisationSelect from './OrganisationSelect.vue'
import { asOptions, blank, lookup, organisations, ownSites, places, purchaseStates, type ReceiptDraft, type Receipt } from './locations'

const props=defineProps<{product:Sku;total:number;initial?:Partial<ReceiptDraft>;fixedLocation?:Position;multiple?:boolean;closeOnOverlayClick?:boolean}>()
const emit=defineEmits<{close:[];save:[receipt:Receipt];saveAtLocation:[receipt:LocationReceipt];saveBatch:[receipts:Inbound[]]}>()
const draft=reactive<ReceiptDraft>({...blank(),...props.initial})
const batch=ref<InstanceType<typeof ReceiptSites>>()
const location=props.fixedLocation
if (location) {
  draft.purchase=purchaseLabel(location.stockType)
  draft.provider=location.providerKey || organisations.find(item=>item.name===location.provider)?.key || ''
}
const attempted=ref(false)
const compact=window.matchMedia('(max-height: 818px)')
const short=ref(compact.matches)
function resize(){short.value=compact.matches}
compact.addEventListener('change',resize)
onBeforeUnmount(()=>compact.removeEventListener('change',resize))
const notPurchased=computed(()=>draft.purchase==='未购买')
const partner=computed(()=>draft.place==='供应商')
const provider=computed(()=>notPurchased.value?lookup(draft.provider):undefined)
const custodian=computed(()=>partner.value?lookup(draft.organisation):undefined)
const sites=computed<Record<string,string>>(()=>{
  if(draft.place==='供应商') return custodian.value?.sites??{}
  return draft.place?ownSites[draft.place]:{}
})
const siteOptions=computed(()=>asOptions([...Object.keys(sites.value),...(partner.value?['其他']:[])]))
const siteTitle=computed(()=>partner.value?(custodian.value?.siteTitle??'货物存放地'):draft.place)
const manual=computed(()=>partner.value&&draft.site==='其他')
const region=computed(()=>manual.value && draft.regionCode ? getChinaRegionLabel(draft.regionCode) : '')
const knownAddress=computed(()=>sites.value[draft.site]??'')
const address=computed(()=>manual.value ? region.value+draft.street.trim() : knownAddress.value)
const amount=computed(()=>props.multiple ? batch.value?.amount??0 : Number(draft.quantity))
const validAmount=computed(()=>Number.isSafeInteger(amount.value) && amount.value>0 && Number.isSafeInteger(props.total+amount.value))
const showAmountError=computed(()=>!validAmount.value && (attempted.value || draft.quantity!==undefined && draft.quantity!==''))
const siteLocked=computed(()=>!draft.place || (partner.value&&!custodian.value))

// Only a storage unit that follows the provider should move with it.
const followsProvider=ref(!draft.organisation||draft.organisation===draft.provider)
function chooseCustodian(key:string){
  followsProvider.value=!key||key===draft.provider
  draft.organisation=key
}
watch(()=>draft.purchase,()=>{ draft.provider='' })
watch(()=>draft.place,()=>{
  followsProvider.value=true
  draft.organisation=partner.value&&provider.value?provider.value.key:''
  draft.site=''
})
watch(provider,item=>{
  if(notPurchased.value&&partner.value&&followsProvider.value) draft.organisation=item?.key??''
})
watch(()=>draft.organisation,()=>{draft.site=''})
watch(()=>draft.site,()=>{
  draft.regionCode=''
  draft.street=''
})
const errors=computed(()=>{
  const e:Partial<Record<keyof ReceiptDraft,string>>={}
  if(!draft.purchase) e.purchase='请选择购买状态'
  if(notPurchased.value&&!provider.value) e.provider='请选择供货方'
  if(!location && !props.multiple) {
    if(!draft.place) e.place='请选择存放位置'
    else if(partner.value&&!custodian.value) e.organisation='请选择存放单位'
    else if(!manual.value&&!knownAddress.value) e.site='请选择'+siteTitle.value
    if(manual.value&&!region.value) e.regionCode='请选择省市区'
    if(manual.value&&!draft.street.trim()) e.street='请输入详细地址'
  }
  if(!props.multiple && !validAmount.value) {
    e.quantity=draft.quantity===undefined || draft.quantity==='' ? '请输入入库数量'
      :amount.value>0?'数量过大，请核对后再填写':'请输入大于 0 的整数'
  }
  return e
})
function feedback(field:keyof ReceiptDraft){
  const message=(attempted.value || (field==='quantity'&&showAmountError.value))?errors.value[field]:''
  return { status:message?'error' as const:undefined,tips:message||'' }
}
let saved=false
function confirm(){
  attempted.value=true
  const {purchase,place,site,note}=draft
  if(saved) return
  if(Object.keys(errors.value).length || !purchase) {
    batch.value?.revealError()
    return
  }
  const common={purchase,provider:provider.value?.key??'',note:note.trim()}
  if(props.multiple) {
    const entries=batch.value?.entries
    if(!entries?.length || !validAmount.value) {
      batch.value?.revealError()
      return
    }
    saved=true
    emit('saveBatch',entries.map(entry=>({...entry,...common})))
    return
  }
  const item={...common,quantity:amount.value}
  saved=true
  if(location) emit('saveAtLocation',{...item,warehouse:location.warehouse})
  else if(place) emit('save',{...item,place,organisation:custodian.value?.key??'',site,address:address.value})
}
</script>

<template>
  <AdminFormDialog :visible="true" header="入库" :data="draft" confirm-function="save"
    :confirmation="{kind:'form',mode:'edit'}" :close-on-overlay-click="props.closeOnOverlayClick"
    :dialog-style="{maxHeight:'calc(100vh - 48px - var(--td-comp-margin-xs))',display:'flex',flexDirection:'column'}"
    :width="multiple?'min(880px, 94vw)':'min(684px, 94vw)'" form-layout="custom" :label-width="120"
    dialog-class-name="receipt-dialog" @confirm="confirm" @close="emit('close')">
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

    <t-form-item v-if="location" label="存储地点" data-receipt-location>
      <LocationAddress :position="location" for-issue/>
    </t-form-item>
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
    <ReceiptSites v-if="multiple" ref="batch" :product="product" :provider="provider?.key??''" :attempted="attempted"/>
    <t-form-item v-else-if="!location" label="存放位置" name="place" required-mark v-bind="feedback('place')">
      <t-radio-group v-model="draft.place" aria-label="存放位置" data-place>
        <t-radio v-for="v in places" :key="v" :value="v">{{v}}</t-radio>
      </t-radio-group>
    </t-form-item>
    <t-form-item v-if="!multiple && !location" label="详细位置" name="site" required-mark
      v-bind="feedback(errors.organisation?'organisation':'site')">
      <div class="receipt-place">
        <div class="receipt-pickers">
          <OrganisationSelect v-if="partner" title="存放单位" data-organisation
            :model-value="draft.organisation" @update:model-value="chooseCustodian"/>
          <t-select :key="draft.place+'-'+draft.organisation" v-model="draft.site" clearable filterable
            :disabled="siteLocked" :options="siteOptions" data-site
            :placeholder="draft.place?controlPlaceholder(siteTitle,'select'):'请先选择存放位置'"/>
        </div>
        <div v-if="knownAddress" class="receipt-address" aria-live="polite" data-address>
          <LocationIcon/><span>{{knownAddress}}</span>
        </div>
      </div>
    </t-form-item>
    <template v-if="!location && manual">
      <t-form-item label="省市区" name="regionCode" required-mark v-bind="feedback('regionCode')">
        <TCascader v-model="draft.regionCode" :options="chinaRegionOptions" :keys="chinaRegionKeys"
          clearable filterable placeholder="请选择省市区" data-region/>
      </t-form-item>
      <t-form-item label="详细地址" name="street" required-mark v-bind="feedback('street')">
        <t-input v-model="draft.street" clearable :maxlength="200" placeholder="请输入详细地址"/>
      </t-form-item>
    </template>
    <div class="receipt-end" :class="{inline:short && manual}">
      <div v-if="!multiple">
        <t-form-item label="入库数量" name="quantity" required-mark v-bind="feedback('quantity')">
          <DecimalInput v-model="draft.quantity" plain :decimal-places="0"
            :input-props="{inputmode:'numeric'}" clearable placeholder="请输入入库数量"
            :status="showAmountError?'error':undefined"/>
        </t-form-item>
      </div>
      <div>
        <t-form-item class="receipt-note" label="备注" name="note" :label-width="short&&manual?68:120">
          <TTextarea v-model="draft.note" :maxlength="200" :autosize="{}" placeholder="请输入备注"/>
        </t-form-item>
      </div>
    </div>
  </AdminFormDialog>
</template>

<style scoped>
.receipt-product, .receipt-total > div, .receipt-address { display:flex; align-items:center; }
.receipt-product {
  justify-content:space-between; gap:var(--td-comp-margin-l);
  border-bottom:1px solid var(--td-component-stroke);
  padding-bottom:var(--td-comp-paddingTB-xl); margin-bottom:var(--td-comp-margin-xxl);
}
.receipt-note { margin-bottom:0; }
.receipt-end { display:grid; grid-template-columns:minmax(0,1fr); column-gap:var(--td-comp-margin-xxl); }
.receipt-end.inline { grid-template-columns:repeat(2,minmax(0,1fr)); }
.total-label { color:var(--td-text-color-secondary); font:var(--td-font-body-small); }
.receipt-total [data-after] { color:var(--td-brand-color); }
.receipt-total { text-align:right; white-space:nowrap; font-variant-numeric:tabular-nums; }
.receipt-total > div { justify-content:flex-end; gap:var(--td-comp-margin-xs); margin-top:var(--td-comp-margin-xs); }
.receipt-total [data-before], .receipt-total [data-after] { font:var(--td-font-title-medium); }
.receipt-total svg { color:var(--td-text-color-secondary); }
.receipt-place { width:100%; min-width:0; }
.receipt-pickers { display:grid; grid-auto-flow:column; grid-auto-columns:minmax(0,1fr); gap:var(--td-comp-margin-m); }
.receipt-purchase { width:100%; }
.receipt-purchase [data-purchase] { min-height:var(--td-comp-size-m); align-items:center; }
.receipt-warning {
  display:flex; align-items:flex-start; gap:var(--td-comp-margin-s); margin-top:var(--td-comp-margin-xs);
  color:var(--td-warning-color-6);
}
.receipt-warning span { font:var(--td-font-body-small); }
.receipt-warning svg { flex:none; margin-top:var(--td-comp-margin-xs); color:var(--td-warning-color); }
.receipt-address {
  align-items:baseline; gap:var(--td-comp-margin-xs); margin-top:var(--td-comp-margin-xs);
  color:var(--td-text-color-secondary); font:var(--td-font-body-small); overflow-wrap:anywhere;
}
.receipt-address svg { align-self:flex-start; flex:none; margin-top:var(--td-comp-margin-xs); }
@media(max-height:818px) {
  .receipt-product { padding-bottom:var(--td-comp-paddingTB-m); margin-bottom:var(--td-comp-margin-m); }
}
@media(max-height:740px) {
  .receipt-product { padding-bottom:0; border-bottom:0; margin-bottom:var(--td-comp-margin-s); }
}
</style>
