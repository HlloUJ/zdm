import { MoveIcon, AddIcon, DeleteIcon } from 'tdesign-icons-vue-next';
import { createApp, h } from 'vue';
import { Button, Dialog, Input, RadioGroup, Radio, Alert, Select, Option, Checkbox } from 'tdesign-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import Preview from './Preview.vue';
const app = createApp(Preview);
for (const c of [Button,Dialog,Input,RadioGroup,Radio,Alert, Select, Option, Checkbox]) app.use(c);
const icons = {move:MoveIcon, add:AddIcon, delete:DeleteIcon};
app.component('TIcon', { props: {name:{type:String,required:true}}, setup(props) {
  return () => h(icons[props.name as keyof typeof icons]);
}});
app.mount('#app');
