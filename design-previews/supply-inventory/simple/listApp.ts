import { Descriptions, DescriptionsItem, Divider, Pagination, Tooltip } from 'tdesign-vue-next'
import { stockPreview } from './mount'
import StockList from './StockList.vue'
import '../receipt-direct/styles.css'
import '../receipt-split/split.css'
import buttons from '@/components/foundation/actions/button-functions.json'

// Register preview actions only in the standalone 01 bundle.
Object.assign(buttons.confirmationActions, { 调拨: '调拨', 出库: '出库', 盘点: '盘点' })

export function createInventory() {
  return stockPreview(StockList).use(Pagination).use(Tooltip).use(Descriptions).use(DescriptionsItem).use(Divider)
}
