import { createApp } from 'vue'
import { Button, Dropdown, Dialog, Empty, Tag, Tabs, TabPanel, Tooltip, Menu, MenuItem, Submenu } from 'tdesign-vue-next'
import 'tdesign-vue-next/es/style/index.css'
import '@/styles/index.css'
import '../v2/layout.css'
import Preview from './Preview.vue'
const app = createApp(Preview)
for (const c of [Button, Dropdown, Dialog, Empty, Tag, Tabs, TabPanel, Tooltip, Menu, MenuItem, Submenu]) app.use(c)
app.mount('#app')
import '../v3/design.css'
import '../v12-r1/detail.css'
import '../v12-r2/revision.css'
import '../v12-r3/compact.css'
import '../v12-r5/after-sales.css'
import '../v12-r6/layout.css'
import './layout.css'
