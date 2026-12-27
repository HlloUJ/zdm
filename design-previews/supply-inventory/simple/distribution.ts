import { places, type Place } from '../receipt/locations'
import type { Balance, Position } from './detail'

type GroupState = {expanded:boolean; current:number; pageSize:number}
type Summary = Balance & {kind:'summary'|'group'; key:string; place?:Place; sites:number; items:number}
type DetailRow = Position & {kind:'position'; span:number}
type PageRow = {kind:'pager'; place:Place; key:string; items:number}
export type DistributionRow = Summary | DetailRow | PageRow

function summary(rows:Position[], place?:Place):Summary {
  const sums = {total:0,locked:0,available:0}
  const locations = new Set<string>()
  for (const row of rows) {
    locations.add(row.warehouse)
    sums.total+=row.total
    sums.locked+=row.locked
    sums.available+=row.available
  }
  return {kind:place?'group':'summary',key:place??'all',place,sites:locations.size,items:rows.length,...sums}
}

// Count all matching balances before slicing. Summary and paging rows never count as stock.
export function distribution(rows:Position[], groups:Record<Place,GroupState>):DistributionRow[] {
  if (!rows.length) return []
  const result:DistributionRow[]=[summary(rows)]
  for (const place of places) {
    const matching=rows.filter(row=>row.place===place)
    if (!matching.length) continue
    result.push(summary(matching,place))
    const {expanded,current,pageSize}=groups[place]
    if (!expanded) continue
    const page=matching.slice((current-1)*pageSize,current*pageSize)
    // Balances at one site are contiguous. Merge their address cells on this page only.
    let first:DetailRow|undefined
    for (const position of page) {
      const row:DetailRow={...position,kind:'position',span:1}
      if (first?.warehouse===position.warehouse) first.span++
      else first=row
      result.push(row)
    }
    if (matching.length>5) result.push({kind:'pager',place,key:'page-'+place,items:matching.length})
  }
  return result
}
