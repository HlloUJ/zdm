import { createCombinedInventory } from '../combined/app'
import { listIssueKey } from '../list-issue/issue'
import IssueDialog from '../list-issue/IssueDialog.vue'
import { listTransferKey } from './registry'
import TransferDialog from './TransferDialog.vue'
import './transfer.css'

createCombinedInventory()
  .provide(listIssueKey, IssueDialog)
  .provide(listTransferKey, TransferDialog)
  .mount('#app')
