import { createApp } from 'vue';
import { Dialog } from 'tdesign-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import Preview from './Preview.vue';
createApp(Preview).use(Dialog).mount('#app');
