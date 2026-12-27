import { createApp, h } from 'vue';
import { Button, Loading, Select, Option, Menu, MenuItem, Submenu, RadioGroup, RadioButton, Row,
  Space, Input, Dialog, Pagination, Table, Tooltip } from 'tdesign-vue-next';
import { LayersIcon, NotificationIcon, LogoutIcon, ChevronDownIcon, CheckIcon, MoneyIcon, BuildingIcon,
  TagIcon, CartIcon, ShopIcon, Fullscreen1Icon, FullscreenExit1Icon } from 'tdesign-icons-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import '@/pages/finished-stock/pricing/sheet.css';
import './layout.css';
import CostPage from './CostPage.vue';
const app = createApp(CostPage);
for (const item of [Button, Loading, Select, Option, Menu, MenuItem, Submenu, RadioGroup, RadioButton,
  Row, Space, Input, Dialog, Pagination, Table, Tooltip]) app.use(item);
const icons = { layers: LayersIcon, notification: NotificationIcon, logout: LogoutIcon, 'chevron-down': ChevronDownIcon,
  check: CheckIcon, money: MoneyIcon, building: BuildingIcon, tag: TagIcon, cart: CartIcon, shop: ShopIcon,
  'fullscreen-1': Fullscreen1Icon, 'fullscreen-exit-1': FullscreenExit1Icon };
app.component('TIcon', { props: { name: { type: String, required: true } },
  setup(props) { return () => h(icons[props.name as keyof typeof icons] ?? LayersIcon); } });
app.mount('#app');
