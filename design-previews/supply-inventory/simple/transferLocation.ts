import { computed, reactive, watch } from 'vue'
import { getChinaRegionLabel } from '@/utils/chinaRegions'
import { asOptions, lookup, organisations, ownSites, type Place } from '../receipt/locations'
import type { Position } from './detail'
import { siteName, type Destination } from './receive'
import type { Sku } from './stock'

// Use the receipt directory, including places that do not yet carry this SKU.
export function useTransferLocation(product:Sku, source?:Position) {
  const draft=reactive({place:'' as Place|'',organisation:'',site:'',regionCode:'',street:'',quantity:'',note:''})
  const partner=computed(()=>draft.place==='供应商')
  const custodian=computed(()=>partner.value?lookup(draft.organisation):undefined)
  const sites=computed<Record<string,string>>(()=>{
    if (draft.place==='供应商') return custodian.value?.sites??{}
    return draft.place?ownSites[draft.place]:{}
  })
  const siteTitle=computed(()=>partner.value?(custodian.value?.siteTitle??'货物存放地'):draft.place)
  const manual=computed(()=>partner.value && draft.site==='其他')
  const region=computed(()=>manual.value && draft.regionCode?getChinaRegionLabel(draft.regionCode):'')
  const knownAddress=computed(()=>sites.value[draft.site]??'')
  const options=computed(()=>{
    const place=draft.place
    if (!place) return []
    const choices=Object.keys(sites.value).filter(site=>!source || siteName(product,{
      place,organisation:draft.organisation,site,address:sites.value[site],
    })!==source.warehouse)
    if (custodian.value) choices.push('其他')
    return asOptions(choices)
  })
  watch(()=>draft.place,()=>{
    const provider=source?.providerKey || organisations.find(item=>item.name===source?.provider)?.key
    draft.organisation=partner.value && provider ? provider : ''
    draft.site=''
  })
  watch(()=>draft.organisation,()=>{draft.site=''})
  watch(()=>draft.site,()=>{
    draft.regionCode=''
    draft.street=''
  })

  const destination=computed<Destination|undefined>(()=>{
    const {place,site,organisation,street}=draft
    if (!place || !site || (partner.value && !custodian.value)) return
    if (manual.value && (!region.value || !street.trim())) return
    const address=manual.value?region.value+street.trim():knownAddress.value
    if (!address) return
    return {place,organisation,site,address}
  })
  const errors=computed(()=>{
    const errors:Partial<Record<keyof typeof draft,string>>={}
    if (!draft.place) errors.place='请选择调入地点'
    else if (partner.value && !custodian.value) errors.site='请选择存放单位'
    else if (!manual.value && !knownAddress.value) errors.site='请选择'+siteTitle.value
    if (manual.value) {
      if (!region.value) errors.regionCode='请选择省市区'
      if (!draft.street.trim()) errors.street='请输入详细地址'
    }
    const target=destination.value
    if (source && target && (siteName(product,target)===source.warehouse ||
        (manual.value && target.address.replace(/\s/g,'')===source.address.replace(/\s/g,'')))) {
      errors[manual.value?'street':'site']='调入地点不能与调出地点相同，请重新选择'
    }
    return errors
  })
  return {draft,partner,custodian,siteTitle,manual,knownAddress,options,destination,errors}
}
