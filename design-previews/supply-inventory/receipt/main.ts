import { Pagination, Tooltip } from 'tdesign-vue-next'
import { stockPreview } from '../simple/mount'
import ReceiptReview from './ReceiptReview.vue'

stockPreview(ReceiptReview).use(Pagination).use(Tooltip).mount('#app')
