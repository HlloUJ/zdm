import { createApp, h } from 'vue';
import { Avatar, Button, Loading, Option, Select } from 'tdesign-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import { AddIcon, CheckIcon, ChevronDownIcon, ChevronUpIcon, LayersIcon, LogoutIcon, NotificationIcon, SearchIcon } from 'tdesign-icons-vue-next';
import Preview from './Preview.vue';

const app = createApp(Preview);
for (const component of [Avatar,Button,Loading,Option,Select]) app.use(component);
// Render packaged SVG components instead of the external sprite loader.
const icons = {
  'chevron-down': ChevronDownIcon, 'chevron-up': ChevronUpIcon, notification: NotificationIcon,
  logout: LogoutIcon, check: CheckIcon, add: AddIcon, layers: LayersIcon, search: SearchIcon,
};
app.component('TIcon', {
  props: { name: { type: String, required: true } },
  setup(props) { return () => h(icons[props.name as keyof typeof icons]); },
});
app.mount('#app');
