import { Descriptions, DescriptionsItem, Divider, Pagination, Tooltip } from 'tdesign-vue-next'
import { stockPreview } from './mount'
import StockList from './StockList.vue'
import buttons from '@/components/foundation/actions/button-functions.json'

// The transfer action is registered only in the standalone 01 bundle.
Object.assign(buttons.confirmationActions, { 调拨: '调拨' })

stockPreview(StockList).use(Pagination).use(Tooltip).use(Descriptions).use(DescriptionsItem).use(Divider).mount('#app')
