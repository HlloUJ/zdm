import { createInventory } from '../simple/listApp'
import { purchaseChangeKey } from '../simple/purchaseChange'
import PurchaseDialog from '../purchase-change/PurchaseDialog.vue'
import '../purchase-change/layout.css'
import { changePurchase } from './change'

export function createCombinedInventory() {
  return createInventory().provide(purchaseChangeKey, { dialog: PurchaseDialog, save: changePurchase })
}
