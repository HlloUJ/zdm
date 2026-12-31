import { computed, reactive } from 'vue'
import { count, type Sku } from './stock'
import { useReceiptBatch, type ReceiptRow, type Portion } from './receiptBatch'
import { positiveQuantity } from './positiveQuantity'
import type { Inbound } from './receive'

export const fields = [
  { key: 'paid', label: '已购买入库' },
  { key: 'unpaid', label: '未购买入库' },
] as const

export function quantity(part: Portion) {
  if (!positiveQuantity.test(String(part.quantity))) return 0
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

export function useDirectReceipt(product: Sku) {
  const {lookup}=product.directory
  const {rows,add,remove,active}=useReceiptBatch(product)
  const notes = reactive<Record<number,string>>({})
  // Empty quantities with a note must be caught before receipts() skips unused sites.
  function needsQuantity(row: ReceiptRow) {
    return !!notes[row.id]?.trim() && fields.every(({key}) => {
      const value = row[key].quantity
      return value == null || value === ''
    })
  }
  const used = computed(() => rows.value.filter(row => increase(row) > 0))
  const paid = computed(() => used.value.reduce((sum,row) => sum + quantity(row.paid), 0))
  const unpaid = computed(() => used.value.reduce((sum,row) => sum + quantity(row.unpaid), 0))
  const sum = computed(() => paid.value + unpaid.value)
  const base = computed(() => count(product))
  const overflow = computed(() => base.value + sum.value > 2147483647)
  const issue = computed(() => rows.value.find(row =>
    needsQuantity(row) || invalid(row.paid) || invalid(row.unpaid) || (quantity(row.unpaid) && !lookup(row.provider))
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
  return { rows, active, notes, needsQuantity, used, paid, unpaid, base, sum, overflow, issue, add, discard, receipts }
}
