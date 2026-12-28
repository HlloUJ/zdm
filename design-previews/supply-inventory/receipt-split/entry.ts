import { Tooltip } from 'tdesign-vue-next'
import { stockPreview } from '../simple/mount'
import App from './App.vue'
import '../receipt-direct/styles.css'
import './split.css'

stockPreview(App).use(Tooltip).mount('#app')
