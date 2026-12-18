import { createApp } from 'vue'
import { Button, Dropdown, Dialog, Tag, Menu, MenuItem, Submenu, ImageViewer } from 'tdesign-vue-next'
import 'tdesign-vue-next/es/style/index.css'
import '@/styles/index.css'
import '../v2/layout.css'
import Preview from './Preview.vue'
const app = createApp(Preview)
for (const c of [Button, Dropdown, Dialog, Tag, Menu, MenuItem, Submenu, ImageViewer]) app.use(c)
app.mount('#app')
import '../v3/design.css'
import './detail.css'
