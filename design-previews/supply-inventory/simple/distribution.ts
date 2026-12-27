import { places } from '../receipt/locations'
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

// Keep a site and all its purchase lines together on the same page.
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

// Page whole sites first. Contact information and subtotals are for display only.
export function displayRows(sites:SiteBalance[]) {
  return sites.flatMap(site=>{
    const grouped=site.rows.length>1
    // Only a row that identifies one balance can start a transfer.
    const header={key:'site-'+site.warehouse,kind:'main',site,quantity:grouped?null:site,
      position:grouped?undefined:site.first}
    const contact={key:'contact-'+site.warehouse,kind:'info',site}
    if (!grouped) return [header,contact]
    const lines=site.rows.map(position=>({
      key:'item-'+position.key,kind:'line',site,position,quantity:position,
    }))
    const subtotal={key:'subtotal-'+site.warehouse,kind:'subtotal',site,quantity:site}
    return [header,contact,...lines,subtotal]
  })
}
