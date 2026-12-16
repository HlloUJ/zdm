import { createApp, h } from 'vue';
import { Button, Loading, Option, Select, Menu, MenuItem, Submenu, Tabs, InputNumber,
  Form, FormItem, Table, RadioGroup, RadioButton } from 'tdesign-vue-next';
import { UsergroupIcon, LayersIcon, NotificationIcon, LogoutIcon, ChevronDownIcon, CheckIcon } from 'tdesign-icons-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import Preview from './Preview.vue';

const app = createApp(Preview);
for (const item of [Button,Loading,Option,Select,Menu,MenuItem,Submenu,Tabs,InputNumber,
  Form,FormItem,Table,RadioGroup,RadioButton]) app.use(item);
const icons = { usergroup:UsergroupIcon, layers:LayersIcon, notification:NotificationIcon,
  logout:LogoutIcon, 'chevron-down':ChevronDownIcon, check:CheckIcon };
app.component('TIcon', {
  props: {name:{type:String,required:true}},
  setup(props) { return () => h(icons[props.name as keyof typeof icons]); },
});
app.mount('#app');
