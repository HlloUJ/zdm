import type { InventoryLine } from '@/services/supplyInventory'
import { describe, type Position } from '../detail'
import { distribution } from '../distribution'
import { positiveQuantity } from '../positiveQuantity'
import { unheld, type Sku } from '../stock'

export const canIssue = (product: Sku) => product.bins.some(bin => unheld(bin) > 0)

export type Source = Position & { quantity: string }
export type IssueSite = {
  name: string; address: string; total: number; limit: number; lines: Source[]; note: string
}

export function issueSites(product: Sku): IssueSite[] {
  const sites = distribution(describe(product).positions)[0]?.sites ?? []
  return sites.map(site => {
    const lines = site.rows.map(row => ({ ...row, quantity: '' }))
    return {
      name: site.warehouse, address: site.first.address, total: site.total, lines,
      limit: lines.reduce((sum, row) => sum + Math.max(0, row.available), 0),
      note: '',
    }
  })
}

export function lineError(row: Source) {
  if (!row.quantity) return ''
  if (!positiveQuantity.test(row.quantity)) return '请输入大于 0 的整数'
  if (Number(row.quantity) > row.available) return '超过可出库数量'
  return ''
}
export const amount = (row: Source) => lineError(row) ? 0 : Number(row.quantity)
export const subtotal = (site: IssueSite) => site.lines.reduce((sum, row) => sum + amount(row), 0)
export const needsQuantity = (site: IssueSite) => !!site.note.trim() && !site.lines.some(row => row.quantity)
export const hasExcess = (site: IssueSite) => site.lines.some(lineError)

export function issueLines(product:Sku, sites:IssueSite[]):InventoryLine[] {
  if (sites.some(site=>needsQuantity(site) || hasExcess(site))) return []
  return sites.flatMap(site=>site.lines.filter(row=>amount(row)>0).map(row=>({
    balanceId:product.bins[Number(row.key)].id, quantity:amount(row), note:site.note.trim(),
  })))
}
