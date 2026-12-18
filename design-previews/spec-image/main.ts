import { createApp } from 'vue';
import { Button, Dialog, Input, RadioGroup, Radio, Checkbox } from 'tdesign-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import Preview from './Preview.vue';
const app = createApp(Preview);
for (const c of [Button,Dialog,Input,RadioGroup,Radio,Checkbox]) app.use(c);
app.mount('#app');
