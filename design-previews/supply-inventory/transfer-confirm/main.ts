import { createCombinedInventory } from '../combined/app'
import { listIssueKey } from '../list-issue/issue'
import IssueDialog from '../list-issue/IssueDialog.vue'
import { listTransferKey } from '../list-transfer/registry'
import TransferPreview from './TransferPreview.vue'
import { receiptPickerKey } from '../receipt-split/registry'
import Picker from '../transfer-options/picker/Picker.vue'
import '../list-transfer-multi/allocation.css'
import buttons from '@/components/foundation/actions/button-functions.json'

Object.assign(buttons.confirmationActions, { 添加: '添加', 选择: '选择' })
Object.assign(buttons.confirmationNavigation, { 'review-transfer': '调拨' })

// The integrated preview opens the inventory list. Only the standalone reviews start in a dialog.
if (import.meta.env.CONFIRM_PREVIEW && (!location.hash || (import.meta.env.INCOMING_REVIEW && location.hash==='#finished'))) {
  history.replaceState(null,'','#finished/transfer-mixed')
}
const app=createCombinedInventory()
  .provide(listIssueKey, IssueDialog)
  .provide(listTransferKey, TransferPreview)
if (!import.meta.env.CONFIRM_PREVIEW) app.provide(receiptPickerKey, Picker)
app.mount('#app')
