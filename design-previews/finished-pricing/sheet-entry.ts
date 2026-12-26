import { createApp, h } from 'vue';
import { Button, Loading, Select, Option, Menu, MenuItem, Submenu, RadioGroup, RadioButton, Row,
  Space, Link, Table, Input, Drawer, Dialog, Pagination, Tooltip, Empty, Descriptions, DescriptionsItem } from 'tdesign-vue-next';
import { LayersIcon, NotificationIcon, LogoutIcon, ChevronDownIcon, CheckIcon, MoneyIcon,
  BuildingIcon, TagIcon, Fullscreen1Icon, FullscreenExit1Icon } from 'tdesign-icons-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import Sheet from './Sheet.vue';
import SheetLooks from './SheetLooks.vue';

const { preview, details } = document.getElementById('app')!.dataset;
const app = import.meta.env.MODE === 'looks' && !preview
  ? createApp(SheetLooks)
  : createApp(Sheet, { look: preview, reviewDetail: details !== undefined, categoryReview: details === 'adaptive' });
for (const item of [Button, Loading, Select, Option, Menu, MenuItem, Submenu, RadioGroup, RadioButton,
  Row, Space, Link, Table, Input, Drawer, Dialog, Pagination, Tooltip, Empty, Descriptions, DescriptionsItem]) app.use(item);
const icons = {
  layers: LayersIcon, notification: NotificationIcon, logout: LogoutIcon, 'chevron-down': ChevronDownIcon,
  check: CheckIcon, money: MoneyIcon, building: BuildingIcon, tag: TagIcon,
  'fullscreen-1': Fullscreen1Icon, 'fullscreen-exit-1': FullscreenExit1Icon,
};
app.component('TIcon', {
  props: { name: { type: String, required: true } },
  setup(props) { return () => h(icons[props.name as keyof typeof icons]); },
});
app.mount('#app');
