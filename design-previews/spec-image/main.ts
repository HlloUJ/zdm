import { MoveIcon, AddIcon, DeleteIcon, EditIcon, SettingIcon } from 'tdesign-icons-vue-next';
import { createApp, h } from 'vue';
import { Button, Dialog, Input, RadioGroup, Radio, Alert, Select, Option, Checkbox, Form, FormItem, Table, InputNumber, Link } from 'tdesign-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import '@/styles/index.css';
import Preview from './Preview.vue';
const app = createApp(Preview);
for (const c of [Button,Dialog,Input,RadioGroup,Radio,Alert, Select, Option, Checkbox, Form, FormItem, Table, InputNumber, Link]) app.use(c);
const icons = {move:MoveIcon, add:AddIcon, delete:DeleteIcon, edit:EditIcon, setting:SettingIcon};
app.component('TIcon', { props: {name:{type:String,required:true}}, setup(props) {
  return () => h(icons[props.name as keyof typeof icons]);
}});
app.mount('#app');
