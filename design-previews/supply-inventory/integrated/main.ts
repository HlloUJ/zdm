import { createApp,h } from 'vue'
import { Button, Input, InputNumber, Checkbox, RadioGroup, RadioButton, Tabs, TabPanel, Tag, Link, Table, Space,
  Menu, MenuItem, Submenu, Select, Option, Popup, Loading, Form, FormItem, Row, Col, Drawer, Dialog, Pagination, Empty,
  Card, Alert, Descriptions, DescriptionsItem, Tooltip, Divider, Textarea, Badge, Steps, StepItem } from 'tdesign-vue-next'
import { LayersIcon, NotificationIcon, LogoutIcon, ChevronDownIcon, ChevronRightIcon,
 CheckIcon, CheckCircleFilledIcon, MoneyIcon, BuildingIcon, TagIcon, JumpIcon, AddIcon,
 ShopIcon, LocationIcon, SearchIcon, DownloadIcon,UploadIcon,RefreshIcon,HelpCircleIcon,ArrowLeftIcon,CalculatorIcon,ArrowRightIcon,DeleteIcon,CloseIcon,FileIcon } from 'tdesign-icons-vue-next'
import 'tdesign-vue-next/es/style/index.css'
import '@/styles/index.css'
import Preview from './Workspace.vue'
import '../inventory.css'
import './workspace.css'
const app = createApp(Preview)
for (const widget of [Button, Input, InputNumber, Checkbox, RadioGroup, RadioButton, Tabs, TabPanel, Tag, Link, Table, Space,
  Menu, MenuItem, Submenu, Select, Option, Popup, Loading, Form, FormItem, Row, Col, Drawer, Dialog, Pagination, Empty,
  Card, Alert, Descriptions, DescriptionsItem, Tooltip, Divider, Textarea, Badge, Steps, StepItem]) app.use(widget)
// The generic icon loader fetches a remote sprite. Use bundled SVGs in the offline preview.
const icons = {
  layers:LayersIcon, notification:NotificationIcon, logout:LogoutIcon, 'chevron-down':ChevronDownIcon,
  'chevron-right':ChevronRightIcon, check:CheckIcon, 'check-circle-filled':CheckCircleFilledIcon,
  money:MoneyIcon, building:BuildingIcon, tag:TagIcon, jump:JumpIcon, add:AddIcon,
  shop:ShopIcon, location:LocationIcon, search:SearchIcon, download:DownloadIcon, upload:UploadIcon, refresh:RefreshIcon,
  'help-circle':HelpCircleIcon, 'arrow-left':ArrowLeftIcon, 'arrow-right':ArrowRightIcon,calculator:CalculatorIcon,
  delete:DeleteIcon,close:CloseIcon,file:FileIcon,
}
app.component('TIcon',{props:{name:{type:String,required:true}},
  setup(props){ return ()=>h(icons[props.name as keyof typeof icons]) }
})
app.mount('#app')
