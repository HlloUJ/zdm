import { inject, type InjectionKey } from 'vue'
import type { DirectoryData, Place } from '@/services/supplyInventory'
export type { Place }
export const purchaseStates = ['已购买', '未购买'] as const
export const places = ['装点猫仓库', '装点猫门店', '供应商'] as const
export const directories = ['供应商','租户'] as const
export type Directory = typeof directories[number]
export interface ReceiptDraft {
  purchase: typeof purchaseStates[number] | ''
  provider: string
  quantity: number | string | undefined
  note: string
}
export type Receipt = {
  purchase: typeof purchaseStates[number]; provider: string; ref: string; place: Place; organisation: string
  site: string; address: string; quantity: number; note: string
}
// The selector shows human-readable labels, while movement requests carry directory keys only.
export function buildDirectory(data: DirectoryData | null) {
  const sites = data?.sites ?? []
  const byRef = new Map(sites.map(site=>[site.ref,site]))
  const organisations = (data?.parties ?? []).map(({key,name,type})=>({
    key,name,label:name+'（'+type+'）',kind:(type==='供应商'?'供应商':'租户') as Directory,
    tenantType:type==='供应商'?undefined:type,
    siteTitle:type==='城市合伙人门店'?'门店':'货物存放地',
  }))
  const lookup=(key?:string)=>organisations.find(item=>item.key===key)
  return {sites,byRef,organisations,lookup}
}
export const directoryKey:InjectionKey<ReturnType<typeof buildDirectory>>=Symbol('inventory-directory')
export function useDirectory() { return inject(directoryKey)! }
