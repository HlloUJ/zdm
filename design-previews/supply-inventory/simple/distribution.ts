import { places } from '../receipt/locations'
import type { Balance, Position } from './detail'

export const locationScopes=['总体汇总',...places] as const
export type LocationScope=typeof locationScopes[number]

function sum(rows:Balance[]):Balance {
  return rows.reduce((s,row)=>({
    total:s.total+row.total, locked:s.locked+row.locked, available:s.available+row.available,
  }),{total:0,locked:0,available:0})
}

// Keep the original positions for exact order and movement links. A shared address
// must stay on one page even if it has multiple providers or both purchase states.
function bySite(positions:Position[]){
  const sites=new Map<string,Position[]>()
  for(const row of positions){
    const rows=sites.get(row.warehouse)
    if(rows) rows.push(row)
    else sites.set(row.warehouse,[row])
  }
  return [...sites.values()].map(rows=>{
    const first=rows[0]
    return {warehouse:first.warehouse,first,rows,...sum(rows)}
  })
}
export type SiteBalance=ReturnType<typeof bySite>[number]

export function distribution(positions:Position[]){
  const groups=places.map(name=>{
    const matching=positions.filter(row=>row.place===name)
    return {name,sites:bySite(matching),entries:matching.length,...sum(matching)}
  })
  const overall={name:locationScopes[0],sites:groups.flatMap(group=>group.sites),entries:positions.length,...sum(groups)}
  return [overall,...groups]
}
export type LocationSummary=ReturnType<typeof distribution>[number]

// Page sites first. The header of a mixed site is a subtotal, never a counted position.
export function displayRows(sites:SiteBalance[]) {
  return sites.flatMap(site=>{
    const header={key:'site-'+site.warehouse,site,position:null,quantity:site}
    const lines=site.rows.length>1 ? site.rows.map(position=>({
      key:'item-'+position.key,site,position,quantity:position,
    })) : []
    return [header,...lines]
  })
}
