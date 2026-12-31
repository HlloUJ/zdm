import { RadioButton, Tooltip } from 'tdesign-vue-next'
import { stockPreview } from '../simple/mount'
import App from './App.vue'
import './styles.css'

stockPreview(App).use(RadioButton).use(Tooltip).mount('#app')
