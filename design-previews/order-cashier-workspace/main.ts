import { createApp } from 'vue';
import {
  AutoComplete, Button, Card, Checkbox, CheckTag, Descriptions, DescriptionsItem, Dialog, Drawer, Empty,
  InputNumber, Radio, RadioGroup, Select, Table, TreeSelect,
} from 'tdesign-vue-next';
import Preview from './Preview.vue';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import './preview.css';

const app = createApp(Preview);
for (const component of [
  AutoComplete, Button, Card, Checkbox, CheckTag, Descriptions, DescriptionsItem, Dialog, Drawer, Empty,
  InputNumber, Radio, RadioGroup, Select, Table, TreeSelect,
]) app.use(component);
app.mount('#app');
