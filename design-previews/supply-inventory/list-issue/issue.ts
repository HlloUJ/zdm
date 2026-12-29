import type { Component, InjectionKey } from 'vue'
import { describe, type Position } from '../simple/detail'
import { distribution } from '../simple/distribution'
import { positiveQuantity } from '../simple/positiveQuantity'
import { own, save, unheld, type Sku } from '../simple/stock'

export const listIssueKey: InjectionKey<Component> = Symbol('list-issue')
export const canIssue = (product: Sku) => product.bins.some(bin => unheld(bin) > 0)

export type Source = Position & { limit: number; quantity: string }
export type IssueSite = {
  name: string; address: string; total: number; limit: number; lines: Source[]; note: string
}

export function issueSites(product: Sku, example: boolean): IssueSite[] {
  const sites = distribution(describe(product).positions)[0].sites
  return sites.map(site => {
    const lines = site.rows.map(row => {
      const limit = Math.max(0, row.available)
      // Only the bookmarked review scenario has pre-filled inputs.
      const preset = row.warehouse === '装点猫中心仓' ? 2 : row.stockType === own ? 3 : 5
      const sample = example && limit && (row.warehouse === '装点猫中心仓' || row.warehouse === '福建石材厂仓库')
      return { ...row, limit, quantity: sample ? String(Math.min(limit, preset)) : '' }
    })
    return {
      name: site.warehouse, address: site.first.address, total: site.total, lines,
      limit: lines.reduce((sum, row) => sum + row.limit, 0),
      note: example && site.warehouse === '福建石材厂仓库' ? '两种库存分开打包，随同一车发出' : '',
    }
  })
}

export function lineError(row: Source) {
  if (!row.quantity) return ''
  if (!positiveQuantity.test(row.quantity)) return '请输入大于 0 的整数'
  if (Number(row.quantity) > row.limit) return '超过可出库数量'
  return ''
}
export const amount = (row: Source) => lineError(row) ? 0 : Number(row.quantity)
export const subtotal = (site: IssueSite) => site.lines.reduce((sum, row) => sum + amount(row), 0)
export const needsQuantity = (site: IssueSite) => !!site.note.trim() && !site.lines.some(row => row.quantity)
export const hasExcess = (site: IssueSite) => site.lines.some(lineError)

// Use the existing single-line issue on a copy. No partial updates if any source is invalid.
export function saveIssues(product: Sku, sites: IssueSite[]) {
  const next = { ...product, bins: product.bins.map(bin => ({ ...bin })), history: [...product.history] }
  for (const site of sites) {
    if (needsQuantity(site) || hasExcess(site)) return
    for (const row of site.lines) {
      if (!row.quantity) continue
      const source = next.bins[Number(row.key)]
      if (!source || source.warehouse !== row.warehouse || source.stockType !== row.stockType ||
        source.provider !== row.provider) return
      if (!save(next, { action: '出库', source, amount: amount(row) }, site.note)) return
    }
  }
  if (next.history.length === product.history.length) return
  product.bins = next.bins
  product.history = next.history
  return next.history[0]
}
