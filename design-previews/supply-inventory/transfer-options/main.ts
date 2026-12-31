import { stockPreview } from '../simple/mount'
import { createCombinedInventory } from '../combined/app'
import { listIssueKey } from '../list-issue/issue'
import IssueDialog from '../list-issue/IssueDialog.vue'
import { listTransferKey } from '../list-transfer/registry'
import buttons from '@/components/foundation/actions/button-functions.json'
import Compare from './Compare.vue'
import '../list-transfer-multi/allocation.css'
import Confirmation from './confirm/Confirmation.vue'
import ComparisonPicker from './picker/ComparisonPicker.vue'
import { picker } from './plans'

if (new URLSearchParams(location.search).has('plan')) {
  // Reuse the list as a backdrop. Never register these components in the complete preview.
  history.replaceState(null, '', '#finished/transfer')
  Object.assign(buttons.confirmationActions, { 添加:'添加', 选择:'选择' })
  createCombinedInventory().provide(listIssueKey,IssueDialog).provide(listTransferKey,picker ? ComparisonPicker : Confirmation).mount('#app')
} else {
  stockPreview(Compare).mount('#app')
}
