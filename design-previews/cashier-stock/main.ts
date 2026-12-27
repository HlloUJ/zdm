import { createApp } from 'vue';
import { AutoComplete, Button, Dialog, Empty, Input, InputNumber, Tag, Tooltip } from 'tdesign-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import '@/pages/store-bundles/editor/editor.css';
import '@/pages/store-bundles/editor/drag-selection.css';
import '@/pages/order/sales/cashier/cashier.css';
import Preview from './Preview.vue';

const app = createApp(Preview);
for (const component of [AutoComplete, Button, Dialog, Empty, Input, InputNumber, Tag, Tooltip]) app.use(component);
app.mount('#app');
