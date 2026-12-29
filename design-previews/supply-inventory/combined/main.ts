import { createInventory } from '../simple/listApp'
import { purchaseChangeKey } from '../simple/purchaseChange'
import PurchaseDialog from '../purchase-change/PurchaseDialog.vue'
import '../purchase-change/layout.css'
import { changePurchase } from './change'

createInventory()
  .provide(purchaseChangeKey, { dialog: PurchaseDialog, save: changePurchase })
  .mount('#app')
