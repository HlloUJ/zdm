import { inject, type Component, type InjectionKey } from 'vue'
import type { Position } from './detail'
import type { Change, Sku } from './stock'

// The original 01 review stays independently runnable with its original dialog.
type PurchaseChange = {
  dialog: Component
  save: (product: Sku, row: Position, amount: number, provider: string, note: string) => Change | undefined
}
export const purchaseChangeKey: InjectionKey<PurchaseChange> = Symbol('purchase-change')
export function usePurchaseChange() {
  const purchase = inject(purchaseChangeKey, null)
  const canChange = (row: Position) => (purchase ? row.total : row.available) > 0
  return { purchase, canChange }
}
