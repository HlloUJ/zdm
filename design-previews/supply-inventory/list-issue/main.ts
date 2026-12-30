import { createCombinedInventory } from '../combined/app'
import { listIssueKey } from './issue'
import IssueDialog from './IssueDialog.vue'

createCombinedInventory().provide(listIssueKey, IssueDialog).mount('#app')
