import { places } from '../receipt/locations'
import type { Position } from './detail'

export const locationScopes=['总体汇总',...places] as const
export type LocationScope=typeof locationScopes[number]

export function summary(rows:Position[]) {
  const sums = {total:0,locked:0,available:0}
  const sites = new Set<string>()
  for (const row of rows) {
    sites.add(row.warehouse)
    sums.total+=row.total
    sums.locked+=row.locked
    sums.available+=row.available
  }
  return {rows,sites:sites.size,...sums}
}

// Classify by the physical storage site, independently of the provider or purchase state.
export function distribution(positions:Position[]) {
  const groups=places.map(name=>({name,...summary(positions.filter(row=>row.place===name))}))
  const overall={name:locationScopes[0],...summary(groups.flatMap(group=>group.rows))}
  return [overall,...groups]
}
export type LocationSummary=ReturnType<typeof distribution>[number]
