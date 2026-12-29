import { places } from './locations'
import type { Balance, Position } from './detail'
import { own, type StockType } from './stock'

export const purchaseLabel=(type:StockType)=>type===own?'已购买':'未购买'

export const locationScopes=['总体汇总',...places] as const
export type LocationScope=typeof locationScopes[number]

function sum(rows:Balance[]):Balance {
  return rows.reduce((s,row)=>({
    total:s.total+row.total, locked:s.locked+row.locked, available:s.available+row.available,
  }),{total:0,locked:0,available:0})
}

// Group all purchase lines for a site in one card.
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
  const groups=places.flatMap(name=>{
    // A stocktake can leave reservations at an empty site. Filter locations, not ledger totals.
    const matching=positions.filter(row=>row.place===name)
    const sites=bySite(matching).filter(site=>site.total>0)
    if (!sites.length) return []
    const entries=sites.reduce((count,site)=>count+site.rows.length,0)
    return [{name,sites,entries,...sum(matching)}]
  })
  if (!groups.length) return []
  const overall={
    name:locationScopes[0], sites:groups.flatMap(group=>group.sites),
    entries:groups.reduce((count,group)=>count+group.entries,0), ...sum(positions),
  }
  return [overall,...groups]
}
export type LocationSummary=ReturnType<typeof distribution>[number]
