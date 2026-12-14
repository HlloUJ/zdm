import { createApp } from 'vue'
import { Button, Card, Divider, Input, Tag } from 'tdesign-vue-next'
import Preview from './Preview.vue'
import 'tdesign-vue-next/es/style/index.css'
import '../../src/styles/index.css'
import '../../src/pages/selection-center/selection-center.css'
import './grid.css'

const app = createApp(Preview)
for (const component of [Button, Card, Divider, Input, Tag]) app.use(component)
app.mount('#app')
