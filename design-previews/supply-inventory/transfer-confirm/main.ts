import { createCombinedInventory } from '../combined/app'
import { listIssueKey } from '../list-issue/issue'
import IssueDialog from '../list-issue/IssueDialog.vue'
import { listTransferKey } from '../list-transfer/registry'
import TransferPreview from './TransferPreview.vue'
import '../list-transfer-multi/allocation.css'
import buttons from '@/components/foundation/actions/button-functions.json'

Object.assign(buttons.confirmationActions, { 添加: '添加', 选择: '选择' })
Object.assign(buttons.confirmationNavigation, { 'review-transfer': '调拨' })

// Only this proposal opens straight into the annotated example.
if (!location.hash || (import.meta.env.INCOMING_REVIEW && location.hash==='#finished')) {
  history.replaceState(null,'','#finished/transfer-mixed')
}
createCombinedInventory()
  .provide(listIssueKey, IssueDialog)
  .provide(listTransferKey, TransferPreview)
  .mount('#app')
