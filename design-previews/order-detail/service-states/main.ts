import { createApp } from 'vue';
import TDesign from 'tdesign-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import '../v2/layout.css';
import Preview from './Preview.vue';

createApp(Preview).use(TDesign).mount('#app');
