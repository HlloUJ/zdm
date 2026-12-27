import { Descriptions, DescriptionsItem, Divider, Pagination, Tooltip } from 'tdesign-vue-next'
import { stockPreview } from './mount'
import StockList from './StockList.vue'
import buttons from '@/components/foundation/actions/button-functions.json'

// These captions exist only in the standalone 01 bundle.
Object.assign(buttons.confirmationNavigation, { 'review-transfer': '确认' })
Object.assign(buttons.confirmationActions, { 调拨: '调拨' })

stockPreview(StockList).use(Pagination).use(Tooltip).use(Descriptions).use(DescriptionsItem).use(Divider).mount('#app')
