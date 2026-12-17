<template>
  <section class="guide" :class="'v'+version">
    <header>
      <h1 class="form-section-title">指导价设置</h1>
      <div class="hint">指导价不区分门店级别。门店级别价格请在「门店级别管理」中设置。</div>
    </header>

    <t-table v-if="version===1" row-key="id" :data="rows" :columns="columns" class="matrix">
      <template #kind="{row}"><Kind :item="row"/></template>
      <template #priceTitle><span class="star">*</span>价格系数</template>
      <template #editing="{row}"><Coefficient :item="row"/></template>
      <template #example="{row}"><span class="result">{{ price(row) }}</span></template>
      <template #action="{row}"><Save :item="row"/></template>
    </t-table>

    <div v-else-if="version===2" class="parallel form-grid">
      <article v-for="row in rows" :key="row.id">
        <Kind :item="row"/>
        <Coefficient :item="row" with-label />
        <div class="sample">
          <span>成本价 ¥100.00</span><ArrowRightIcon/><span>指导价 <b>{{ price(row) }}</b></span>
        </div>
        <Save :item="row"/>
      </article>
    </div>

    <div v-else-if="version===3" class="split">
      <div class="choices">
        <button v-for="row in rows" :key="row.id" type="button" :aria-pressed="active===row.id"
          @click="select(row.id)">
          <Kind :item="row"/><span class="saved">{{ row.saved }}</span><ChevronRightIcon/>
        </button>
      </div>
      <article :key="active">
        <h2>{{ current.label }}</h2>
        <Coefficient :item="current" with-label/>
        <div class="inline-example">以成本价 ¥100.00 为例，指导价为 <b>{{ price(current) }}</b></div>
        <Save :item="current"/>
      </article>
    </div>

    <template v-else-if="version===4">
      <t-tabs :value="active" :list="tabs" @change="select"/>
      <div :key="active" class="focus">
        <div>
          <Coefficient :item="current" with-label/>
          <Save :item="current"/>
        </div>
        <div class="calculation">
          <div><span>示例成本价</span><b>¥100.00</b></div>
          <CloseIcon/>
          <div><span>价格系数</span><b>{{ valid(current) ? current.draft : '—' }}</b></div>
          <EqualIcon/>
          <div><span>{{ current.label }}</span><b class="output">{{ price(current) }}</b></div>
        </div>
      </div>
    </template>

    <div v-else class="accordion">
      <article v-for="row in rows" :key="row.id">
        <button type="button" :aria-expanded="active===row.id" @click="select(row.id)">
          <Kind :item="row"/><span class="saved">已保存系数　{{ row.saved }}</span>
          <ChevronUpIcon v-if="active===row.id"/><ChevronDownIcon v-else/>
        </button>
        <div v-if="active===row.id" class="expanded">
          <Coefficient :item="row" with-label/><Save :item="row"/>
          <span>成本价 ¥100.00 时，指导价为 <b>{{ price(row) }}</b></span>
        </div>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, h, reactive, ref } from 'vue';
import { Button, MessagePlugin } from 'tdesign-vue-next';
import { ModuleIcon, NutIcon, LayersIcon, ChevronDownIcon, ChevronUpIcon, ChevronRightIcon,
  ArrowRightIcon, CloseIcon, EqualIcon } from 'tdesign-icons-vue-next';
import { formConfirmationText } from '@/components/foundation/actions/confirmation';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import Coefficient from './Coefficient.vue';

defineProps<{ version: number }>();
const tabs = ['成品指导价','配件指导价','大板指导价'].map((label,value)=>({label,value}));
const samples = ['5.00','2.50','3.00'];
const rows = reactive(tabs.map(({label,value:id})=>({
  id, label, saved:samples[id], draft:samples[id], error:''
})));
type Row = typeof rows[number];
const active = ref(0);
const current = computed(()=>rows[active.value]);
function select(id:number|string) {
  if (active.value===Number(id)) return;
  current.value.draft = current.value.saved;
  current.value.error = '';
  active.value = Number(id);
}
const symbols = [ModuleIcon,NutIcon,LayersIcon];
const Kind = ({item}:{item:Row}) => h('span',{class:'kind'},[
  h(symbols[item.id],{size:'20px','aria-hidden':true}),item.label
]);
const columns = [
  {colKey:'kind',title:'指导价类型'},
  {colKey:'saved',title:'已保存系数'},
  {colKey:'editing',title:'priceTitle'},
  {colKey:'example',title:'指导价示例（成本价 ¥100.00）',width:'27%',align:'right'},
  {colKey:'action',title:'操作',align:'center',width:'17%'}
];
function valid(item:Row) {
  return /^\d+(?:\.\d{1,2})?$/.test(String(item.draft)) && Number(item.draft)>=1;
}
function price(item:Row) {
  return valid(item) ? '¥'+(Number(item.draft)*100).toFixed(2) : '—';
}
function save(item:Row) {
  if (!valid(item)) {
    item.error = !item.draft ? '请输入价格系数' : '价格系数不能小于1.00';
    return;
  }
  item.saved = item.draft = Number(item.draft).toFixed(2);
  item.error = '';
  MessagePlugin.success(item.label+'已模拟保存');
}
const Save = ({item}:{item:Row}) => h(Button,{
  theme:buttonTheme('save'),onClick:()=>save(item),'data-save':item.id
},()=>formConfirmationText('edit'));
</script>

<style scoped>
.guide {
  max-width:1120px;
  padding: 0 32px 32px;
  background:var(--td-bg-color-container);
  border-radius:var(--zdm-admin-card-radius);
  color:var(--td-text-color-primary);
  font:var(--td-font-body-medium);
  font-variant-numeric:tabular-nums;
  display:flow-root;
}
h1 { font:var(--td-font-title-large); font-weight:400; }
h2 { font:var(--td-font-title-medium); margin:0; }
.hint,.saved,.inline-example,.expanded>span,.sample,.calculation { color:var(--td-text-color-secondary); }
header { margin-bottom:24px; }
:deep(.kind) { display:inline-flex; gap:10px; align-items:center; font:var(--td-font-mark-medium); vertical-align:middle; }
:deep(.kind svg) { color:var(--td-brand-color); }
.star { color:var(--td-error-color); margin-right:4px; }
.result,b { font:var(--td-font-mark-medium); color:var(--td-text-color-primary); }
.matrix :deep(td) { height:80px; }
.v2 { max-width:1264px; }
.parallel { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); border-top:1px solid var(--td-component-stroke); }
.parallel article { padding-top:28px; display:grid; justify-items:start; gap:24px; position:relative; }
.parallel article+article::before {
  content:''; position:absolute; inset:28px auto 0 -16px; border-left:1px solid var(--td-component-stroke);
}
.parallel :deep(.kind) { font:var(--td-font-title-medium); }
.sample { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.sample b,.inline-example b,.expanded b { color:var(--td-brand-color); }
.v3,.v5 { max-width:960px; }
.split { display:grid; grid-template-columns: 32% 1fr; border-top:1px solid var(--td-component-stroke); padding-top:24px; }
.choices { padding-right:24px; border-right:1px solid var(--td-component-stroke); }
button[aria-pressed],button[aria-expanded] {
  display:flex; padding:0 16px; background:transparent; border:0; width:100%; align-items:center;
  gap:12px; height:64px; color:inherit; font:inherit; cursor:pointer;
}
button[aria-pressed] { border-radius:var(--td-radius-default); }
button[aria-pressed]:hover,button[aria-expanded]:hover { background:var(--td-bg-color-container-hover); }
button[aria-pressed=true],button[aria-expanded=true] { background:var(--td-brand-color-light); color:var(--td-brand-color); }
.saved { margin-left:auto; }
[aria-pressed=true] .saved { color:inherit; }
.split article { padding:8px 40px; display:grid; gap:24px; justify-items:start; }
.inline-example { margin-left:80px; }
.split :deep([data-save]),.focus :deep([data-save]) { margin-left:80px; }
.v4 { max-width:1080px; }
.v4 header { margin-bottom:12px; }
.focus { display:grid; grid-template-columns: 38% 1fr; gap:40px; align-items:start; padding-top:32px; }
.focus :deep([data-save]) { margin-top:24px; }
.calculation {
  display:flex; justify-content:space-evenly; align-items:center;
  gap:12px; background:var(--td-bg-color-secondarycontainer); padding:20px 16px;
  border-radius:var(--td-radius-medium);
}
.calculation div { display:grid; gap:8px; }
.calculation b { font:var(--td-font-title-large); }
.calculation .output { color:var(--td-brand-color); }
.accordion { border-block-start:1px solid var(--td-component-stroke); }
.accordion article { border-bottom:1px solid var(--td-component-stroke); }
.expanded { display:grid; grid-template-columns:minmax(230px,340px) auto 1fr; gap:16px; align-items:center; padding:28px 16px; }
@media(max-width:1200px) {
  .parallel { grid-template-columns:1fr; gap:0; }
  .parallel article { grid-template-columns:1fr 2fr 1.5fr auto; align-items:center; gap:16px; padding:24px 0; }
  .parallel article+article { border-top:1px solid var(--td-component-stroke); }
  .parallel article+article::before { display:none; }
  .parallel article:last-child { padding-bottom:0; }
  .sample { gap:2px; display:grid; }
  .sample svg { display:none; }
  .focus { gap:24px; }
  .split article { padding-right:0; }
  .choices { padding-right:12px; }
  button[aria-pressed] { gap:4px; padding:0 8px; }
  .expanded { grid-template-columns:minmax(210px,1fr) auto auto; }
}
</style>
