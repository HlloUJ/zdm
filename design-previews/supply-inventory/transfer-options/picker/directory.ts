import { organisations, ownSites, type Directory } from '../../receipt/locations'
import type { Destination } from '../../simple/receive'

export const categories = ['仓库','门店','供应商','租户'] as const
export type Category = typeof categories[number]
export type AddressParts = { region:string; street:string }
export type Choice = {
  id:string; category:Category; owner:string; target:Destination
  manualAddress?:AddressParts
}

// Keep the existing organisation key. Tenant locations share the supplier storage type in the draft.
export function choice(category:Category, owner:string, target:Destination):Choice {
  const {site,organisation,address}=target
  const id=[category, organisation, site, site==='其他'?address:''].join('/')
  return {id,category,owner,target}
}
function own(category:'仓库'|'门店',place:keyof typeof ownSites) {
  return Object.entries(ownSites[place]).map(([site,address])=>
    choice(category,'',{site,address,place,organisation:''}))
}
function partners(category:Directory) {
  return organisations.filter(org=>org.kind===category).flatMap(org=>
    Object.entries(org.sites).map(([site,address])=>
      choice(category,org.name,{site,address,place:'供应商',organisation:org.key})))
}
export const directory = [...own('仓库','装点猫仓库'), ...own('门店','装点猫门店'),
  ...partners('供应商'), ...partners('租户')]

export const normalize=(s:string)=> (s ?? '').replace(/\s/g,'').toLowerCase()
export const matches=(item:Choice, query:string)=>
  [item.target.site,item.owner,item.target.address].some(value=>normalize(value).includes(normalize(query)))
