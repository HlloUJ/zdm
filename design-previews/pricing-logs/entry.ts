import { createApp, h } from 'vue';
import {
  Button, Loading, Select, Option, Menu, MenuItem, Submenu, RadioGroup, RadioButton, Row, Space, Link, Table,
  Input, Drawer, Dialog, Pagination, Tooltip, Form, FormItem, DateRangePicker, Checkbox, Tag, Divider, Tabs, TabPanel,
} from 'tdesign-vue-next';
import { LayersIcon, NotificationIcon, LogoutIcon, ChevronDownIcon, CheckIcon, MoneyIcon, BuildingIcon,
  TagIcon, Fullscreen1Icon, FullscreenExit1Icon, SearchIcon, RefreshIcon } from 'tdesign-icons-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import './layout.css';
import Preview from './Preview.vue';
const app = createApp(Preview);
for (const item of [Button,Loading,Select,Option,Menu,MenuItem,Submenu,RadioGroup,RadioButton,Row,Space,Link,
  Table,Input,Drawer,Dialog,Pagination,Tooltip,Form,FormItem,DateRangePicker,Checkbox,Tag,Divider,Tabs,TabPanel]) app.use(item);
const icons = { layers: LayersIcon, notification: NotificationIcon, logout: LogoutIcon, 'chevron-down': ChevronDownIcon,
  check: CheckIcon, money: MoneyIcon, building: BuildingIcon, tag: TagIcon, search: SearchIcon, refresh: RefreshIcon,
  'fullscreen-1': Fullscreen1Icon, 'fullscreen-exit-1': FullscreenExit1Icon };
app.component('TIcon', { props: { name: { type: String, required: true } },
  setup(props) { return () => h(icons[props.name as keyof typeof icons]); } });
app.mount('#app');
