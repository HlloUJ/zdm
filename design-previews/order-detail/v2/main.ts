import { createApp } from 'vue'
import { Button, Dropdown, Dialog, Tag, Table, Menu, MenuItem, Submenu, Tabs, TabPanel, RadioGroup, RadioButton, ImageViewer } from 'tdesign-vue-next'
import 'tdesign-vue-next/es/style/index.css'
import '@/styles/index.css'
import './layout.css'
import Preview from './Preview.vue'
const app = createApp(Preview)
for (const c of [Button, Dropdown, Dialog, Tag, Table, Menu, MenuItem, Submenu, Tabs, TabPanel, RadioGroup, RadioButton, ImageViewer]) app.use(c)
app.mount('#app')
import './design.css'
