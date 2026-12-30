import { computed, reactive } from 'vue'
import { lookup } from '../receipt/locations'
import { count, type Sku } from '../simple/stock'
import { useReceiptBatch, type ReceiptRow, type Portion } from '../simple/receiptBatch'
import type { Inbound } from '../simple/receive'

export const fields = [
  { key: 'paid', label: '已购买入库' },
  { key: 'unpaid', label: '未购买入库' },
] as const

export function quantity(part: Portion) {
  const n = Number(part.quantity)
  return n > 0 && Number.isSafeInteger(n) ? n : 0
}
export function invalid(part: Portion) {
  return part.quantity != null && part.quantity !== '' && !quantity(part)
}
export const increase = (row: ReceiptRow) => quantity(row.paid) + quantity(row.unpaid)
export function fill(row: ReceiptRow, key: 'paid' | 'unpaid', value: Portion['quantity']) {
  row[key].quantity = value
  if (key === 'unpaid' && !quantity(row.unpaid)) row.provider = ''
}

export function useDirectReceipt(product: Sku, example: boolean) {
  // Reuse the site's inventory snapshot, address book and sample data only.
  // Neither creating a location nor editing a note selects it for the batch.
  const { rows, add, remove, active } = useReceiptBatch(product, example, false)
  const notes = reactive<Record<number, string>>({})
  if (example) {
    for (const row of rows.value) {
      if (row.name === '装点猫中心仓') notes[row.id] = '放在 2 号库靠门处'
      if (row.name === '福建石材厂仓库') notes[row.id] = '未购买的 3 张由工厂单独预留'
    }
  }
  const used = computed(() => rows.value.filter(row => increase(row) > 0))
  const paid = computed(() => used.value.reduce((sum,row) => sum + quantity(row.paid), 0))
  const unpaid = computed(() => used.value.reduce((sum,row) => sum + quantity(row.unpaid), 0))
  const sum = computed(() => paid.value + unpaid.value)
  const base = computed(() => count(product))
  const overflow = computed(() => !Number.isSafeInteger(base.value + sum.value))
  const issue = computed(() => rows.value.find(row =>
    invalid(row.paid) || invalid(row.unpaid) || (quantity(row.unpaid) && !lookup(row.provider))
  ))

  function receipts(): Inbound[] {
    if (issue.value || overflow.value) return []
    const entries: Inbound[] = []
    for (const row of used.value) {
      const target = row.added ?? { warehouse: row.name }
      const note = notes[row.id]?.trim() || ''
      if (quantity(row.paid)) entries.push({ ...target, note, purchase: '已购买', quantity: quantity(row.paid), provider: '' })
      if (quantity(row.unpaid)) entries.push({ ...target, note, purchase: '未购买', quantity: quantity(row.unpaid), provider: row.provider })
    }
    return entries
  }
  function discard(row: ReceiptRow) {
    delete notes[row.id]
    remove(row)
  }
  return { rows, active, notes, used, paid, unpaid, base, sum, overflow, issue, add, discard, receipts }
}
