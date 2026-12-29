import { createCombinedInventory } from '../combined/app'
import { listIssueKey } from '../list-issue/issue'
import IssueDialog from '../list-issue/IssueDialog.vue'
import { listTransferKey } from '../list-transfer/registry'
import TransferDialog from './AllocationDialog.vue'
import './allocation.css'

import buttons from '@/components/foundation/actions/button-functions.json'

Object.assign(buttons.confirmationActions, { 添加: '添加', 选择: '选择' })
Object.assign(buttons.confirmationNavigation, { 'review-transfer': '调拨' })
createCombinedInventory()
  .provide(listIssueKey, IssueDialog)
  .provide(listTransferKey, TransferDialog)
  .mount('#app')
