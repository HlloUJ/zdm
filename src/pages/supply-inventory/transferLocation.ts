import { computed, reactive, watch } from 'vue'
import type { Place } from './locations'
import type { Position } from './detail'
import type { Destination } from './receive'
import type { Sku } from './stock'

// The detail form moves a single balance. Use the same read-only directory as the list.
export function useTransferLocation(product:Sku, source:Position) {
  const {lookup,sites}=product.directory
  const draft=reactive({place:'' as Place|'',organisation:'',site:'',quantity:'',note:''})
  const partner=computed(()=>draft.place==='供应商')
  const custodian=computed(()=>partner.value?lookup(draft.organisation):undefined)
  const siteTitle=computed(()=>partner.value?(custodian.value?.siteTitle??'货物存放地'):draft.place)
  const choices=computed(()=>sites.filter(s=>s.place===draft.place && s.ref!==source.ref &&
    (!partner.value || s.custodian===draft.organisation)))
  const options=computed(()=>choices.value.map(s=>({
    label:choices.value.some(o=>o.ref!==s.ref && o.name===s.name)?s.name+'（'+s.address+'）':s.name,
    value:s.ref,
  })))
  watch(()=>draft.place,()=>{
    draft.organisation=partner.value ? source.providerKey ?? '' : ''
    draft.site=''
  })
  watch(()=>draft.organisation,()=>{draft.site=''})
  const destination=computed<Destination|undefined>(()=>{
    const item=choices.value.find(s=>s.ref===draft.site)
    if (item) return {ref:item.ref,place:item.place,organisation:item.custodian,site:item.name,address:item.address}
  })
  const errors=computed(()=>{
    const errors:Partial<Record<keyof typeof draft,string>>={}
    if (!draft.place) errors.place='请选择调入地点'
    else if (partner.value && !custodian.value) errors.site='请选择存放单位'
    else if (!destination.value) errors.site='请选择'+siteTitle.value
    return errors
  })
  return {draft,partner,custodian,siteTitle,options,destination,errors}
}
