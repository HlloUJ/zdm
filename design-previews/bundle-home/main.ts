import { createApp, defineComponent, h, type Component } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import {
  Avatar, Button, Card, Checkbox, CheckTag, ConfigProvider, Descriptions, DescriptionsItem, Dialog, Drawer, Dropdown, Empty, Form, FormItem, Input, InputNumber, Link, Menu, MenuItem,
  Option, Pagination, Paragraph, RadioButton, RadioGroup, Row, Select, Space, Submenu, TabPanel, Table, Tabs, Tag, Tooltip, Loading, Popconfirm,
} from 'tdesign-vue-next';
import {
  AddIcon, AddressBookIcon, AssignmentIcon, ChevronDownIcon, ChevronRightIcon, City8Icon, ClearIcon, DeleteIcon,
  ComponentGridIcon, DashboardIcon, DownloadIcon, FolderIcon, LayersIcon, LogoutIcon, MoneyIcon, NotificationIcon, PlayCircleIcon,
  RollbackIcon, SecuredIcon, ShopIcon, ToolsIcon, UploadIcon, UsergroupIcon, VehicleIcon,
} from 'tdesign-icons-vue-next';
import BundleHome from './BundleHome.vue';
import { homePath } from './preview-context';
import 'tdesign-vue-next/es/style/index.css';
import '../../src/styles/index.css';
import '../../src/pages/selection-center/selection-center.css';
import './layout.css';

const icons: Record<string, Component> = {
  add: AddIcon, 'address-book': AddressBookIcon, assignment: AssignmentIcon, 'chevron-down': ChevronDownIcon,
  'chevron-right': ChevronRightIcon, 'city-8': City8Icon, 'component-grid': ComponentGridIcon,
  clear: ClearIcon, delete: DeleteIcon, rollback: RollbackIcon, upload: UploadIcon, download: DownloadIcon,
  'play-circle': PlayCircleIcon,
  dashboard: DashboardIcon, folder: FolderIcon, layers: LayersIcon, logout: LogoutIcon,
  money: MoneyIcon, notification: NotificationIcon, secured: SecuredIcon,
  shop: ShopIcon, tools: ToolsIcon, usergroup: UsergroupIcon, vehicle: VehicleIcon,
};
const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: homePath, component: BundleHome }],
});
const app = createApp(BundleHome);
for (const component of [Avatar, Button, Card, Checkbox, CheckTag, ConfigProvider, Descriptions, DescriptionsItem, Dialog, Drawer, Dropdown, Empty, Form, FormItem, Input, InputNumber,
  Link, Menu, MenuItem, Option, Pagination, Paragraph, RadioButton, RadioGroup, Row, Select, Space, Submenu, TabPanel, Table, Tabs, Tag, Tooltip,
  Loading, Popconfirm]) app.use(component);
app.component('TIcon', defineComponent({
  inheritAttrs: false,
  props: { name: { type: String, required: true } },
  setup: (props, { attrs }) => () => h(icons[props.name] || ComponentGridIcon, attrs),
}));
router.push(homePath).then(() => {
  app.use(router);
  app.mount('#app');
});
