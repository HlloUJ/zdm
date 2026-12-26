import { RadioButton, Tooltip } from 'tdesign-vue-next'
import { stockPreview } from './mount'
import StockList from './StockList.vue'

stockPreview(StockList).use(RadioButton).use(Tooltip).mount('#app')
