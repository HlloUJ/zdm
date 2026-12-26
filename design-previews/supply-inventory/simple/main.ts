import {createApp, h, type Component} from 'vue'
import {Button, Input, Select, Option, Radio, RadioGroup, Link, Table, Space, Menu, MenuItem, Submenu,
  Popup, Loading, Form, FormItem, Row, Col, Dialog, Empty} from 'tdesign-vue-next'
import {LayersIcon, NotificationIcon, LogoutIcon, ChevronDownIcon, ChevronRightIcon, CheckIcon,
  CheckCircleFilledIcon, MoneyIcon, BuildingIcon, TagIcon, JumpIcon, ShopIcon, LocationIcon, RefreshIcon,
  ArrowRightIcon, SearchIcon, CloseIcon} from 'tdesign-icons-vue-next'
import 'tdesign-vue-next/es/style/index.css'
import '@/styles/index.css'
import Inventory from './Inventory.vue'
import './layout.css'

const app = createApp(Inventory)
for (const widget of [Button, Input, Select, Option, Radio, RadioGroup, Link, Table, Space, Menu, MenuItem, Submenu,
  Popup, Loading, Form, FormItem, Row, Col, Dialog, Empty]) app.use(widget)
const icons:Record<string,Component> = {
  layers:LayersIcon, notification:NotificationIcon, logout:LogoutIcon, 'chevron-down':ChevronDownIcon,
  'chevron-right':ChevronRightIcon, check:CheckIcon, 'check-circle-filled':CheckCircleFilledIcon,
  money:MoneyIcon, building:BuildingIcon, tag:TagIcon, jump:JumpIcon, shop:ShopIcon, location:LocationIcon,
  refresh:RefreshIcon, 'arrow-right':ArrowRightIcon, search:SearchIcon, close:CloseIcon,
}
app.component('TIcon',{props:{name:{type:String,required:true}},setup(props){return ()=>h(icons[props.name])}})
app.mount('#app')
