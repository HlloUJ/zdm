import { createApp, h } from 'vue';
import TDesign from 'tdesign-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import './layout.css';
import Preview from './Preview.vue';
import {ShopIcon, DashboardIcon, LayersIcon, AddressBookIcon, AssignmentIcon, MoneyIcon,
  ChevronDownIcon, ChevronUpIcon} from 'tdesign-icons-vue-next';
const icons = {shop:ShopIcon,dashboard:DashboardIcon,layers:LayersIcon,'address-book':AddressBookIcon,
  assignment:AssignmentIcon,money:MoneyIcon,'chevron-down':ChevronDownIcon,'chevron-up':ChevronUpIcon};
const app=createApp(Preview).use(TDesign);
app.component('t-icon',({name,...attrs})=>h(icons[name],attrs));
app.mount('#app');
