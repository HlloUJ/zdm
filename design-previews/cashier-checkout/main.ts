import { createApp } from 'vue';
import { Button, Cascader, Dialog, Input, InputNumber, Checkbox, Radio, RadioGroup, Textarea, Link, Select, Tag, Tooltip } from 'tdesign-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import '@/pages/store-bundles/editor/editor.css';
import '@/pages/store-bundles/editor/drag-selection.css';
import '@/pages/order/sales/cashier/cashier.css';
import Preview from './Preview.vue';

const app = createApp(Preview);
for (const part of [Button, Cascader, Dialog, Input, InputNumber, Checkbox, Radio, RadioGroup, Textarea, Link, Select, Tag, Tooltip]) app.use(part);
app.mount('#app');
