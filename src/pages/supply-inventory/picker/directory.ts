import type { Sku } from '../stock'
import type { Destination } from '../receive'

export const siteTypes=['平台仓库','合伙人门店','内部供应商','外部供应商'] as const
export type Choice={id:string; category:typeof siteTypes[number]; owner:string; target:Destination}

// The service filters status and data scope. A directory reference, never a label, identifies a site.
export function readDirectory(directory:Sku['directory'], excluded:Set<string>):Choice[] {
  return directory.sites.filter(s=>!excluded.has(s.ref)).map(({ref,place,custodian,name,address})=>{
    const org=directory.lookup(custodian)
    const category=place==='装点猫仓库'?'平台仓库':place==='装点猫门店'?'合伙人门店':
      org?.kind==='租户'?'内部供应商':'外部供应商'
    return {id:ref,category,owner:org?.name ?? '',target:{ref,place,organisation:custodian,site:name,address}}
  })
}

export const addressText=(item:Choice)=>item.target.address?.trim() || '暂未登记地址'
export const normalize=(s:string)=> (s ?? '').replace(/\s/g,'').toLowerCase()
export const matches=(item:Choice, query:string)=>
  [item.target.site,item.owner,item.target.address].some(value=>normalize(value).includes(normalize(query)))
