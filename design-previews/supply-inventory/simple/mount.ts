import {createApp, h, type Component} from 'vue'
import {Button, Input, Select, Option, Radio, RadioGroup, Link, Table, Space, Menu, MenuItem, Submenu,
  Popup, Loading, Form, FormItem, Row, Col, Dialog, Empty} from 'tdesign-vue-next'
import {LayersIcon, NotificationIcon, LogoutIcon, ChevronDownIcon, ChevronRightIcon, CheckIcon,
  CheckCircleFilledIcon, MoneyIcon, BuildingIcon, TagIcon, JumpIcon, ShopIcon, LocationIcon, RefreshIcon,
  ArrowRightIcon, SearchIcon, CloseIcon, BarcodeIcon} from 'tdesign-icons-vue-next'
import 'tdesign-vue-next/es/style/index.css'
import '@/styles/index.css'
import './layout.css'

export function stockPreview(component:Component) {
  const app = createApp(component)
  for (const widget of [Button, Input, Select, Option, Radio, RadioGroup, Link, Table, Space, Menu, MenuItem, Submenu,
    Popup, Loading, Form, FormItem, Row, Col, Dialog, Empty]) app.use(widget)
  const icons:Record<string,Component> = {
    layers:LayersIcon, notification:NotificationIcon, logout:LogoutIcon, 'chevron-down':ChevronDownIcon,
    'chevron-right':ChevronRightIcon, check:CheckIcon, 'check-circle-filled':CheckCircleFilledIcon,
    money:MoneyIcon, building:BuildingIcon, tag:TagIcon, jump:JumpIcon, shop:ShopIcon, location:LocationIcon,
    barcode:BarcodeIcon, refresh:RefreshIcon, 'arrow-right':ArrowRightIcon, search:SearchIcon, close:CloseIcon,
  }
  app.component('TIcon',{props:{name:{type:String,required:true}},setup(props){return ()=>h(icons[props.name])}})
  return app
}
