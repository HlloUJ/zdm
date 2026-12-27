<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { Cascader as TCascader } from 'tdesign-vue-next'
import { LocationIcon, ArrowRightIcon } from 'tdesign-icons-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import DecimalInput from '@/components/DecimalInput.vue'
import { chinaRegionKeys, chinaRegionOptions, getChinaRegionLabel } from '@/utils/chinaRegions'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import Product from '../simple/Product.vue'
import type { Sku } from '../simple/stock'
import { asOptions, blank, isPartner, locations, places, providers, providerOptions, purchaseStates, siteTitles,
  type ReceiptDraft, type Receipt } from './locations'

const props=defineProps<{product:Sku;total:number;initial?:Partial<ReceiptDraft>}>()
const emit=defineEmits<{close:[];save:[receipt:Receipt]}>()
const draft=reactive<ReceiptDraft>({...blank(),...props.initial})
const attempted=ref(false)
const compact=window.matchMedia('(max-height: 818px)')
const short=ref(compact.matches)
function resize(){short.value=compact.matches}
compact.addEventListener('change',resize)
onBeforeUnmount(()=>compact.removeEventListener('change',resize))
const notPurchased=computed(()=>draft.purchase==='未购买')
const partner=computed(()=>isPartner(draft.place))
const groups=computed<Record<string, Record<string, string>>>(()=>draft.place?locations[draft.place]:{})
const provider=computed(()=>notPurchased.value?providers.find(item=>item.value===draft.provider):undefined)
const providerQuery=ref('')
const providerOpen=ref(false)
const visibleProviders=computed(()=>providerOptions.filter(option=>
  option.children.some(item=>item.label.includes(providerQuery.value))
))
const linkedName=computed(()=>provider.value?.kind===draft.place?provider.value.content:'')
const organisations=computed(()=>{
  const same=linkedName.value
  const options=asOptions(Object.keys(groups.value).filter(name=>name!==same))
  if(same) options.unshift({value:same,label:'同供货方'})
  return options
})
const sites=computed<Record<string,string>>(()=>groups.value[draft.organisation]??{})
const siteOptions=computed(()=>asOptions([...Object.keys(sites.value),...(partner.value?['其他']:[])]))
const siteTitle=computed(()=>draft.place?siteTitles[draft.place]:'详细位置')
const manual=computed(()=>partner.value&&draft.site==='其他')
const region=computed(()=>manual.value && draft.regionCode ? getChinaRegionLabel(draft.regionCode) : '')
const knownAddress=computed(()=>sites.value[draft.site]??'')
const address=computed(()=>manual.value ? region.value+draft.street.trim() : knownAddress.value)
const amount=computed(()=>Number(draft.quantity))
const validAmount=computed(()=>Number.isSafeInteger(amount.value) && amount.value>0 && Number.isSafeInteger(props.total+amount.value))
const showAmountError=computed(()=>!validAmount.value && (attempted.value || draft.quantity!==undefined && draft.quantity!==''))
const siteLocked=computed(()=>!draft.place || (partner.value&&!draft.organisation))

// Reuse the counterparty only once the operator has chosen the storage category.
watch(()=>draft.purchase,()=>{
  draft.provider=''
  providerOpen.value=false
  providerQuery.value=''
})
watch(()=>draft.place,()=>{
  draft.organisation=linkedName.value
  draft.site=''
})
watch(linkedName,(name,previous)=>{
  // Independently chosen custodians keep their addresses. A linked site must be picked again.
  if (notPurchased.value && partner.value && (!draft.organisation || draft.organisation===previous)) {
    draft.organisation=name
  }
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
  if(!draft.place) e.place='请选择存放位置'
  else if(partner.value&&!draft.organisation) e.organisation='请选择'+draft.place
  else if(!manual.value&&!knownAddress.value) e.site='请选择'+siteTitle.value
  if(manual.value&&!region.value) e.regionCode='请选择省市区'
  if(manual.value&&!draft.street.trim()) e.street='请输入详细地址'
  if(!validAmount.value) {
    e.quantity=draft.quantity===undefined || draft.quantity==='' ? '请输入入库数量'
      :amount.value>0?'数量过大，请核对后再填写':'请输入大于 0 的整数'
  }
  return e
})
function feedback(field:keyof ReceiptDraft,hint=''){
  const message=(attempted.value || (field==='quantity'&&showAmountError.value))?errors.value[field]:''
  return { status:message?'error' as const:undefined,tips:message||hint }
}
let saved=false
function confirm(){
  attempted.value=true
  const {purchase,place,organisation,site,note}=draft
  if(saved || Object.keys(errors.value).length || !place || !purchase) return
  saved=true
  emit('save',{purchase,provider:provider.value?.label??'',place,organisation:partner.value?organisation:'',
    site,address:address.value,quantity:amount.value,note:note.trim()})
}
</script>

<template>
  <AdminFormDialog :visible="true" header="入库" :data="draft" confirm-function="save"
    :confirmation="{kind:'form',mode:'edit'}" :close-on-overlay-click="false"
    :dialog-style="{maxHeight:'calc(100vh - 96px)',display:'flex',flexDirection:'column'}"
    width="min(684px, 94vw)" form-layout="custom" :label-width="120"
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

    <t-form-item label="装点猫购买" name="purchase" required-mark v-bind="feedback('purchase')">
      <t-radio-group v-model="draft.purchase" aria-label="装点猫购买" data-purchase>
        <t-radio v-for="v in purchaseStates" :key="v" :value="v">{{v}}</t-radio>
      </t-radio-group>
    </t-form-item>
    <t-form-item v-if="notPurchased" label="供货方" name="provider" required-mark
      v-bind="feedback('provider',providerOpen?'':'仅登记供货方已为装点猫单独预留的数量')">
      <t-select data-provider v-model="draft.provider" v-model:input-value="providerQuery" :options="visibleProviders"
        filterable clearable placeholder="请选择供货方" @popup-visible-change="providerOpen=$event"/>
    </t-form-item>
    <t-form-item label="存放位置" name="place" required-mark v-bind="feedback('place')">
      <t-radio-group v-model="draft.place" aria-label="存放位置" data-place>
        <t-radio v-for="v in places" :key="v" :value="v">{{v}}</t-radio>
      </t-radio-group>
    </t-form-item>
    <t-form-item label="详细位置" name="site" required-mark v-bind="feedback(errors.organisation?'organisation':'site')">
      <div class="receipt-place">
        <div class="receipt-pickers" :class="{linked:partner&&linkedName&&draft.organisation===linkedName}">
          <t-select v-if="partner" :key="draft.place+'-'+linkedName" v-model="draft.organisation" clearable
            :filterable="!linkedName"
            :options="organisations" :placeholder="controlPlaceholder(draft.place,'select')" data-organisation/>
          <t-select :key="draft.place+'-'+draft.organisation" v-model="draft.site" clearable filterable
            :disabled="siteLocked" :options="siteOptions" data-site
            :placeholder="draft.place?controlPlaceholder(siteTitle,'select'):'请先选择存放位置'"/>
        </div>
        <div v-if="knownAddress" class="receipt-address" aria-live="polite" data-address>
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
    <div class="receipt-end" :class="{inline:short && manual}">
      <div>
        <t-form-item label="入库数量" name="quantity" required-mark v-bind="feedback('quantity')">
          <DecimalInput v-model="draft.quantity" plain :decimal-places="0" :suffix="product.unit"
            :input-props="{inputmode:'numeric'}" clearable placeholder="请输入入库数量"
            :status="showAmountError?'error':undefined"/>
        </t-form-item>
      </div>
      <div>
        <t-form-item label="备注" name="note" :label-width="short&&manual?68:120">
          <t-input v-model="draft.note" clearable placeholder="请输入备注（选填）"/>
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
  padding-bottom:var(--td-comp-paddingTB-xl); margin-bottom:var(--td-comp-margin-xl);
}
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
.receipt-pickers.linked { grid-template-columns: minmax(0,1fr) minmax(0,2fr); }
.receipt-address {
  align-items:baseline; gap:var(--td-comp-margin-xs); margin-top:var(--td-comp-margin-s);
  color:var(--td-text-color-secondary); font:var(--td-font-body-medium); overflow-wrap:anywhere;
}
.receipt-address svg { align-self:flex-start; flex:none; margin-top:var(--td-comp-margin-xs); }
@media(max-height:818px) {
  .receipt-product { padding-bottom:var(--td-comp-paddingTB-m); margin-bottom:var(--td-comp-margin-m); }
}
@media(max-height:740px) {
  .receipt-product { padding-bottom:0; border-bottom:0; margin-bottom:var(--td-comp-margin-s); }
}
</style>
