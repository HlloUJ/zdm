import { createApp } from 'vue';
import { Form, FormItem, Input, Button, Checkbox, Message } from 'tdesign-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import Preview from './Preview.vue';
import './login.css';
import './collection.css';
import './minimal.css';
import './sunroom.css';

const app = createApp(Preview);
for (const component of [Form, FormItem, Input, Button, Checkbox, Message]) app.use(component);
app.mount('#app');
