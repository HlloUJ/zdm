import { createApp } from 'vue';
import {
  AutoComplete, Button, Card, Checkbox, CheckTag, Descriptions, DescriptionsItem, Dialog, Drawer, Empty,
  InputNumber, Radio, RadioGroup, Select, Table, Tag, TreeSelect,
} from 'tdesign-vue-next';
import Preview from './Preview.vue';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import '@/pages/store-bundles/editor/editor.css';
import '@/pages/store-bundles/editor/drag-selection.css';
import './preview.css';
import './bundle-layout.css';

const app = createApp(Preview);
for (const component of [
  AutoComplete, Button, Card, Checkbox, CheckTag, Descriptions, DescriptionsItem, Dialog, Drawer, Empty,
  InputNumber, Radio, RadioGroup, Select, Table, Tag, TreeSelect,
]) app.use(component);
app.mount('#app');
