import { createApp } from 'vue'
import { Badge, Button, Divider, Empty, Link, Pagination, RadioGroup, RadioButton } from 'tdesign-vue-next'
import Preview from './Preview.vue'
import 'tdesign-vue-next/es/style/index.css'
import '../../src/styles/index.css'
import '../../src/pages/selection-center/selection-center.css'
import './basket.css'

const app = createApp(Preview)
for (const component of [Badge, Button, Divider, Empty, Link, Pagination, RadioGroup, RadioButton]) app.use(component)
app.mount('#app')
