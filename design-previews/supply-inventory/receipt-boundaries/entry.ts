import { nextTick } from 'vue'
import { Tooltip } from 'tdesign-vue-next'
import { stockPreview } from '../simple/mount'
import App from './App.vue'
import '../receipt-direct/styles.css'
import './boundaries.css'

stockPreview(App).use(Tooltip).mount('#app')

if (location.hash.split('/')[3] === 'focus') {
  nextTick(() => requestAnimationFrame(() => {
    const input = document.querySelector<HTMLInputElement>('[data-location="福建石材厂仓库"] [data-qty="unpaid"] input')
    input?.focus({ preventScroll: true })
  }))
}
