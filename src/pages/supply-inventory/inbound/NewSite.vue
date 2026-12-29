<script setup lang="ts">
import {computed, reactive, ref} from 'vue'
import {Cascader as TCascader} from 'tdesign-vue-next'
import {LocationIcon} from 'tdesign-icons-vue-next'
import {AdminFormDialog} from '@/components/foundation'
import {fieldFeedback} from '@/utils/formValidation'
import {rejectFormSubmission} from '@/utils/submitValidation'
import {chinaRegionKeys, chinaRegionOptions, getChinaRegionLabel} from '@/utils/chinaRegions'
import OrganisationSelect from '../OrganisationSelect.vue'
import {asOptions, blank, places, type Place} from '../locations'
import {siteFields, type Destination} from '../receive'
import type {ReceiptRow} from '../receiptBatch'
import type {Sku} from '../stock'
import Product from '../Product.vue'

const props=defineProps<{product:Sku;rows:ReceiptRow[]}>()
const emit=defineEmits<{add:[destination:Destination];close:[]}>()
const draft=reactive(blank())
const {lookup,ownSites}=props.product.directory
const form=ref<InstanceType<typeof AdminFormDialog>>()
const attempted=ref(false)
const partner=computed(()=>draft.place==='供应商')
const custodian=computed(()=>partner.value?lookup(draft.organisation):undefined)
const sites=computed<Record<string,string>>(()=>draft.place==='供应商'?custodian.value?.sites??{}:draft.place?ownSites[draft.place]:{})
const title=computed(()=>partner.value?custodian.value?.siteTitle??'货物存放地':draft.place||'详细位置')
const manual=computed(()=>partner.value && draft.site==='其他')
const region=computed(()=>draft.regionCode?getChinaRegionLabel(draft.regionCode):'')
const address=computed(()=>manual.value?region.value+draft.street.trim():sites.value[draft.site]??'')
function target(site:string,address:string):Destination {
  return {place:draft.place as Place,organisation:draft.organisation,site,address}
}
function exists(site:string,address:string){
  const targetRef=siteFields(props.product,target(site,address)).siteRef
  return props.rows.some(row=>{
    const existing=props.product.sites[row.name]
    if (site==='其他') return (row.added?.organisation??existing?.organisation)===draft.organisation &&
      row.address.replace(/\s/g,'')===address.replace(/\s/g,'')
    return targetRef===(row.added?siteFields(props.product,row.added).siteRef:existing?.ref)
  })
}
const options=computed(()=>asOptions([...Object.keys(sites.value),...(partner.value?['其他']:[])]).map(option=>{
  const disabled=option.value!=='其他' && exists(option.value,sites.value[option.value])
  return {...option,disabled,label:option.label+(disabled?'（已有）':'')}
}))
function resetSite(organisation='') {
  Object.assign(draft,{organisation,site:'',regionCode:'',street:''})
  attempted.value=false
}
const duplicate=computed(()=>!!address.value && exists(draft.site,address.value))
function feedback(message:string){
  return fieldFeedback(attempted.value && message,message)
}
function submit() {
  attempted.value=true
  if(!draft.place || (partner.value&&!custodian.value) || !address.value ||
    (manual.value && (!region.value || !draft.street.trim())) || duplicate.value) return rejectFormSubmission(form.value)
  emit('add',target(draft.site,address.value))
}
</script>

<template>
  <AdminFormDialog ref="form" :visible="true" header="新增地点" :data="draft" confirm-function="create"
    :confirmation="{kind:'form',mode:'create'}" close-on-overlay-click
    :dialog-style="{maxHeight:'calc(100vh - 52px)',display:'flex',flexDirection:'column'}"
    width="min(660px, 94vw)" form-layout="custom" :label-width="104"
    dialog-class-name="inventory-dialog receipt-dialog inbound-new" @confirm="submit" @close="emit('close')">
    <div class="new-site-product"><Product :p="product" details/></div>
    <t-form-item name="place" label="存放位置" required-mark v-bind="feedback(!draft.place?'请选择存放位置':'')">
      <t-radio-group data-place v-model="draft.place" aria-label="存放位置" @change="resetSite()">
        <t-radio v-for="option in places" :key="option" :value="option">{{option}}</t-radio>
      </t-radio-group>
    </t-form-item>
    <t-form-item v-if="partner" name="organisation" label="存放单位" required-mark
      v-bind="feedback(!custodian?'请选择存放单位':'')">
      <OrganisationSelect data-organisation title="存放单位" :model-value="draft.organisation" @update:model-value="resetSite"/>
    </t-form-item>
    <t-form-item name="site" label="详细位置" required-mark
      v-bind="feedback(draft.place && (!partner || custodian) && !draft.site?'请选择'+title:'')">
      <div class="site-field">
        <t-select data-site :key="draft.place+draft.organisation" v-model="draft.site" :options="options"
          :disabled="!draft.place || (partner&&!custodian)" :placeholder="'请选择'+title" clearable filterable/>
        <div v-if="address && !manual" data-address class="site-address"><LocationIcon/>{{address}}</div>
      </div>
    </t-form-item>
    <template v-if="manual">
      <t-form-item name="regionCode" label="省市区" required-mark v-bind="feedback(!region?'请选择省市区':'')">
        <TCascader data-region v-model="draft.regionCode" :options="chinaRegionOptions" :keys="chinaRegionKeys"
          clearable filterable placeholder="请选择省市区"/>
      </t-form-item>
      <t-form-item name="street" label="详细地址" required-mark
        v-bind="feedback(!draft.street.trim()?'请输入详细地址':duplicate?'此地点已在入库单中':'')">
        <t-input v-model="draft.street" clearable :maxlength="200" placeholder="请输入详细地址"/>
      </t-form-item>
    </template>
  </AdminFormDialog>
</template>

<style scoped>
.new-site-product {border-bottom:1px solid var(--td-component-stroke);padding-bottom:20px;margin-bottom:24px}
.site-field {width:100%;min-width:0}
.site-address {display:flex;gap:4px;align-items:baseline;margin-top:8px;color:var(--td-text-color-secondary);font:var(--td-font-body-small);overflow-wrap:anywhere}
.site-address svg {flex:none;align-self:flex-start;margin-top:2px}
[data-place] {flex-wrap:wrap;gap:8px 0}
</style>
