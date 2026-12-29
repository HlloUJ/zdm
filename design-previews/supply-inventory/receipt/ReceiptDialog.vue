<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { Cascader as TCascader } from 'tdesign-vue-next'
import { LocationIcon } from 'tdesign-icons-vue-next'
import { chinaRegionKeys, chinaRegionOptions, getChinaRegionLabel } from '@/utils/chinaRegions'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import type { Sku } from '../simple/stock'
import ReceiptForm from './ReceiptForm.vue'
import OrganisationSelect from './OrganisationSelect.vue'
import { asOptions, blank, lookup, ownSites, places, type ReceiptDraft, type Receipt } from './locations'

const props=defineProps<{product:Sku;total:number;initial?:Partial<ReceiptDraft>}>()
const emit=defineEmits<{close:[];save:[receipt:Receipt]}>()
const draft=reactive<ReceiptDraft>({...blank(),...props.initial})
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
const siteLocked=computed(()=>!draft.place || (partner.value&&!custodian.value))

// Only a storage unit that follows the provider should move with it.
const followsProvider=ref(!draft.organisation||draft.organisation===draft.provider)
function chooseCustodian(key:string){
  followsProvider.value=!key||key===draft.provider
  draft.organisation=key
}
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
  if(!draft.place) e.place='请选择存放位置'
  else if(partner.value&&!custodian.value) e.organisation='请选择存放单位'
  else if(!manual.value&&!knownAddress.value) e.site='请选择'+siteTitle.value
  if(manual.value&&!region.value) e.regionCode='请选择省市区'
  if(manual.value&&!draft.street.trim()) e.street='请输入详细地址'
  return e
})
function save(item:Pick<Receipt,'purchase'|'provider'|'quantity'|'note'>){
  if(draft.place) emit('save',{...item,place:draft.place,organisation:custodian.value?.key??'',site:draft.site,address:address.value})
}
</script>

<template>
  <ReceiptForm :product="product" :total="total" :draft="draft" :site-errors="errors" :inline="short && manual"
    @save="save" @close="emit('close')">
    <template #pickers="{ feedback }">
      <t-form-item label="存放位置" name="place" required-mark v-bind="feedback('place')">
        <t-radio-group v-model="draft.place" aria-label="存放位置" data-place>
          <t-radio v-for="v in places" :key="v" :value="v">{{v}}</t-radio>
        </t-radio-group>
      </t-form-item>
      <t-form-item label="详细位置" name="site" required-mark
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
      <template v-if="manual">
        <t-form-item label="省市区" name="regionCode" required-mark v-bind="feedback('regionCode')">
          <TCascader v-model="draft.regionCode" :options="chinaRegionOptions" :keys="chinaRegionKeys"
            clearable filterable placeholder="请选择省市区" data-region/>
        </t-form-item>
        <t-form-item label="详细地址" name="street" required-mark v-bind="feedback('street')">
          <t-input v-model="draft.street" clearable :maxlength="200" placeholder="请输入详细地址"/>
        </t-form-item>
      </template>
    </template>
  </ReceiptForm>
</template>

<style scoped>
.receipt-place { width:100%; min-width:0; }
.receipt-pickers { display:grid; grid-auto-flow:column; grid-auto-columns:minmax(0,1fr); gap:var(--td-comp-margin-m); }
.receipt-address {
  display:flex; align-items:baseline; gap:var(--td-comp-margin-xs); margin-top:var(--td-comp-margin-xs);
  color:var(--td-text-color-secondary); font:var(--td-font-body-small); overflow-wrap:anywhere;
}
.receipt-address svg { align-self:flex-start; flex:none; margin-top:var(--td-comp-margin-xs); }
</style>
