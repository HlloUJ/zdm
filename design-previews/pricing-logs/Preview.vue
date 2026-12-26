<script setup lang="ts">
import { computed, reactive, ref, onMounted, nextTick } from 'vue';
import { SearchIcon, RefreshIcon, SaveIcon, Fullscreen1Icon } from 'tdesign-icons-vue-next';
import AdminTopNav from './AdminTopNav.vue';
import AdminSideMenu from './AdminSideMenu.vue';
import AdminListLayout from '@/components/foundation/AdminListLayout.vue';
import AdminListToolbar from '@/components/foundation/AdminListToolbar.vue';
import AdminPagination from '@/components/foundation/AdminPagination.vue';
import AdminDialog from '@/components/foundation/AdminDialog.vue';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import { modules, records, itemRecords, levels, yuan, type Kind, type RecordRow } from './fixtures';
import Cover from './Cover.vue';
import LogList from './LogList.vue';
import PriceDetail from './PriceDetail.vue';
import ItemDetail from './ItemDetail.vue';
import Value from './Value.vue';

const params = new URLSearchParams(location.search);
const plan = [1,2,3,4,5,6].find(v=>v===Number(params.get('plan'))) ?? 1;
const perItem = plan === 6;
const kind: Kind = (Object.keys(modules) as Kind[]).find(k=>k===params.get('kind')) ?? 'finished';
const title = modules[kind] + '定价';
const slab = kind === 'slab';
const scope = slab ? (perItem ? '大板名称/商品ID/大板编号' : '大板名称/ID/大板编号') : '商品名称/商品ID/规格ID';
const all = perItem ? itemRecords(kind) : records(kind);
const actions = [...new Set(all.map(d=>d.action))];
const drawer = ref(false);
const selected = ref<RecordRow>(all[0]);
const detail = ref(false), displayed = ref(false);
const empty = () => ({ keyword:'', action:'', operator:'', range:[] as string[] });
const filter = reactive(empty());
const applied = ref(empty());
const page = ref(1), pageSize = ref(10);
const filtered = computed(() => {
  const { keyword,action,operator,range } = applied.value;
  return all.filter(row => {
    const values = [row.name,row.productId,...row.items.map(item => item.specId ?? item.label)];
    return values.some(v=>v.toLowerCase().includes(keyword.trim().toLowerCase())) &&
      (!action || row.action === action) && row.user.includes(operator.trim()) &&
      (!range?.[0] || row.when.slice(0,10)>=range[0]) && (!range?.[1] || row.when.slice(0,10)<=range[1]);
  });
});
const shown = computed(()=>filtered.value.slice((page.value-1)*pageSize.value,page.value*pageSize.value));
function query() { applied.value = { ...filter, range:[...(filter.range || [])] }; page.value = 1; }
function reset() { Object.assign(filter,empty()); query(); }
function open(row:RecordRow) { selected.value = row; detail.value=true; }
function changePage({current, pageSize:size}:{current:number;pageSize:number}) {
  page.value = pageSize.value === size ? current : 1;
  pageSize.value = size;
}
const sheetColumns = [
  {colKey:'photo',title:'缩略图',width:76}, {colKey:'name',title: slab ? '大板名称 / 商品ID' : '商品名称 / 商品ID',width:175},
  {colKey:'object',title:slab?'大板编号 / 尺寸':'规格 / 规格ID',width:196}, {colKey:'cost',title:'成本价',align:'right',width:108},
  ...levels.map((title,i)=>({colKey:'price'+i,title,align:'center',width:155})), {colKey:'detail',title:'操作',width:72},
];
const sheet = all.flatMap(row=>row.items.map(item=>({...row,key:item.ref+'-'+row.id,item}))).slice(0,10);
onMounted(async () => {
  document.title = title + '操作日志 · 方案 0' + plan;
  drawer.value = true;
  if (params.get('view')!=='detail') return;
  // A deep link should open on the same settled table as the first row's 详情 link.
  await nextTick();
  await document.fonts.ready;
  await Promise.all(Array.from(document.images, image=>image.decode()));
  await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
  await Promise.allSettled(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished));
  if (drawer.value && !detail.value) open(all[0]);
});
</script>
<template>
  <div class="admin-layout">
    <AdminTopNav inert />
    <div class="admin-shell">
      <AdminSideMenu inert />
      <main class="page zdm-admin-responsive-page">
        <AdminListLayout>
          <template #toolbar>
            <AdminListToolbar has-actions has-auxiliary>
              <div class="base-search" inert>
                <t-input :placeholder="controlPlaceholder(scope,'input')"><template #prefixIcon><SearchIcon /></template></t-input>
                <t-radio-group value="all" variant="default-filled">
                  <t-radio-button value="all">全部{{slab?'大板':'规格'}} {{sheet.length}}</t-radio-button>
                  <t-radio-button value="missing">缺价{{slab?'大板':'规格'}} 0</t-radio-button>
                </t-radio-group>
              </div>
              <template #auxiliary>
                <t-button variant="outline" :theme="buttonTheme('logs')" data-open-log @click="drawer = true">操作日志</t-button>
                <t-button theme="primary" inert><template #icon><SaveIcon /></template>保存</t-button>
                <t-button variant="text" shape="square" inert><Fullscreen1Icon /></t-button>
              </template>
            </AdminListToolbar>
          </template>
          <template #table>
            <div inert>
              <t-table row-key="key" :data="sheet" :columns="sheetColumns" size="small" table-layout="fixed">
                <template #photo="{row}"><Cover :row="row"/></template>
                <template #name="{row}">{{row.name}}<div class="meta">商品ID {{row.productId}}</div></template>
                <template #object="{row}">{{row.item.label}}<div class="meta">{{row.item.ref}}</div></template>
                <template #cost="{row}">{{yuan(row.item.cost)}}</template>
                <template v-for="(_,i) of levels" :key="i" #[`price${i}`]="{row}">
                  <Value v-if="perItem" :price="row.item.after[i]" />
                  <span v-else-if="row.item.after[i]">{{row.item.after[i].rate.toFixed(2)}}　{{yuan(row.item.after[i].amount)}}　{{row.item.after[i].source==='auto'?'跟':'手'}}</span>
                </template>
                <template #detail><t-link theme="primary" hover="color">详情</t-link></template>
              </t-table>
            </div>
          </template>
          <template #pagination><AdminPagination inert :current="1" :page-size="10" :total="sheet.length" /></template>
        </AdminListLayout>
      </main>
    </div>
  </div>
  <t-drawer v-model:visible="drawer" :header="title+'操作日志'" size="min(1400px, 100%)" :footer="false"
    :close-on-esc-keydown="!detail" :close-on-overlay-click="!detail">
    <div class="log-body" :data-plan="plan">
      <t-form class="zdm-admin-filter-form zdm-standard-query" data-query-layout="log" label-width="80px"
        :data="filter" colon @submit="query">
        <div class="standard-query-row">
          <div class="operation-log-filters">
            <t-form-item :label="slab?'大板':'商品'">
              <t-input v-model="filter.keyword" clearable :placeholder="controlPlaceholder(scope,'input')"
                :data-query-search-scope="scope" @enter="query"/>
            </t-form-item>
            <t-form-item v-if="!perItem" label="操作类型">
              <t-select v-model="filter.action" clearable placeholder="请选择操作类型">
                <t-option v-for="action in actions" :key="action" :value="action" :label="action" />
              </t-select>
            </t-form-item>
            <t-form-item label="操作人">
              <t-input v-model="filter.operator" clearable placeholder="请输入操作人" @enter="query"/>
            </t-form-item>
            <t-form-item label="操作时间">
              <t-date-range-picker v-model="filter.range" clearable allow-input value-type="YYYY-MM-DD"
                :placeholder="['请选择开始日期','请选择结束日期']" />
            </t-form-item>
          </div>
          <div class="operation-log-filter-actions">
            <t-button :theme="buttonTheme('search')" @click="query"><template #icon><SearchIcon/></template>查询</t-button>
            <t-button :theme="buttonTheme('reset')" variant="base" @click="reset"><template #icon><RefreshIcon/></template>重置</t-button>
          </div>
        </div>
      </t-form>
      <LogList :plan="plan" :slab="slab" :rows="shown" @detail="open" />
      <AdminPagination :current="page" :page-size="pageSize" :total="filtered.length" @change="changePage" />
    </div>
  </t-drawer>
  <AdminDialog v-model:visible="detail" @opened="displayed=true" @closed="displayed=false" :header="title+'操作详情'" :width="perItem ? 'min(840px, 94vw)' : 'min(1240px, 94vw)'"
    :confirmation="{kind:'close',text:'关闭'}" confirm-function="close" :cancel-btn="null" @confirm="detail=false">
    <ItemDetail v-if="detail && perItem" :data-displayed="displayed" :key="selected.id" :row="selected"/>
    <PriceDetail v-else-if="detail" :data-displayed="displayed" :key="selected.id" :row="selected" :plan="plan"/>
  </AdminDialog>
</template>
