import { Pagination, Tooltip } from 'tdesign-vue-next'
import { stockPreview } from './mount'
import StockList from './StockList.vue'

stockPreview(StockList).use(Pagination).use(Tooltip).mount('#app')
