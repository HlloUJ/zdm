import { Descriptions, DescriptionsItem, Divider, Pagination, RadioButton, Tooltip } from 'tdesign-vue-next'
import { stockPreview } from './mount'
import StockList from './StockList.vue'

stockPreview(StockList).use(Pagination).use(RadioButton).use(Tooltip).use(Descriptions).use(DescriptionsItem).use(Divider).mount('#app')
