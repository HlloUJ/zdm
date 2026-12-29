import { inject, type InjectionKey } from 'vue'
import type { DirectoryData, InventorySite, Place } from '@/services/supplyInventory'
export type { Place }
export const purchaseStates = ['已购买', '未购买'] as const
export const places = ['装点猫仓库', '装点猫门店', '供应商'] as const
export const directories = ['供应商','租户'] as const
export type Directory = typeof directories[number]
export interface ReceiptDraft {
  purchase: typeof purchaseStates[number] | ''
  provider: string
  place: Place | ''
  organisation: string
  site: string
  regionCode: string
  street: string
  quantity: number | string | undefined
  note: string
}
export type Receipt = {
  purchase: typeof purchaseStates[number]; provider: string; place: Place; organisation: string
  site: string; address: string; quantity: number; note: string
}
export function blank():ReceiptDraft {
  return {purchase:'',provider:'',place:'',organisation:'',site:'',regionCode:'',street:'',quantity:undefined,note:''}
}
export const asOptions = (values:string[]) => values.map(value=>({label:value,value}))

// The selector shows human-readable labels, while movement requests carry directory keys only.
export function buildDirectory(data: DirectoryData | null) {
  const sites = data?.sites ?? []
  const refs = new Map<string,InventorySite>()
  function options(items:InventorySite[], group:string) {
    const out: Record<string,string> = Object.create(null)
    for (const site of items) {
      if (!site.address) continue
      const label = site.name in out || site.name === '其他' ? site.name + '（' + site.address + '）' : site.name
      const unique = label in out ? label + ' · ' + site.ref.split(':').at(-1) : label
      out[unique] = site.address
      refs.set(group + '/' + unique, site)
    }
    return out
  }
  const ownSites = {
    装点猫仓库: options(sites.filter(s=>s.place==='装点猫仓库'),'装点猫仓库'),
    装点猫门店: options(sites.filter(s=>s.place==='装点猫门店'),'装点猫门店'),
  }
  const organisations = (data?.parties ?? []).map(({key,name,type})=>({
    key,name,label:name+'（'+type+'）',kind:(type==='供应商'?'供应商':'租户') as Directory,
    tenantType:type==='供应商'?undefined:type,
    siteTitle:type==='城市合伙人门店'?'门店':'货物存放地',
    sites:options(sites.filter(s=>s.custodian===key),key),
  }))
  const lookup=(key?:string)=>organisations.find(item=>item.key===key)
  return {ownSites,organisations,lookup,refs}
}
export const directoryKey:InjectionKey<ReturnType<typeof buildDirectory>>=Symbol('inventory-directory')
export function useDirectory() { return inject(directoryKey)! }
