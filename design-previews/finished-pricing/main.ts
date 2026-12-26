import { createApp, h } from 'vue';
import { Button, Popup, Progress, CheckboxGroup, Loading, Option, Select, Menu, MenuItem, Submenu, RadioGroup, RadioButton, Checkbox,
  Link, Tag, Table, Input, InputNumber, Tooltip, Drawer, Dialog, Switch, Tabs, TabPanel, Form, FormItem,
  Descriptions, DescriptionsItem, Empty, Alert } from 'tdesign-vue-next';
import { LayersIcon, NotificationIcon, LogoutIcon, ChevronDownIcon, CheckIcon, MoneyIcon,
  BuildingIcon, TagIcon } from 'tdesign-icons-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import Review from './Review.vue';

const app = createApp(Review);
for (const item of [Button, Popup, Progress, CheckboxGroup, Loading, Option, Select, Menu, MenuItem, Submenu, RadioGroup, RadioButton,
  Checkbox, Link, Tag, Table, Input, InputNumber, Tooltip, Drawer, Dialog, Switch, Tabs, TabPanel,
  Form, FormItem, Descriptions, DescriptionsItem, Empty, Alert]) app.use(item);
const icons = {
  layers: LayersIcon, notification: NotificationIcon, logout: LogoutIcon, 'chevron-down': ChevronDownIcon,
  check: CheckIcon, money: MoneyIcon, building: BuildingIcon, tag: TagIcon,
};
app.component('TIcon', {
  props: { name: { type: String, required: true } },
  setup(props) { return () => h(icons[props.name as keyof typeof icons]); },
});
app.mount('#app');
