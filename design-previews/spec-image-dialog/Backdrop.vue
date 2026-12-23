<script setup lang="ts">
import { computed } from 'vue';
import AdminBrand from '@/components/AdminBrand.vue';
import { LayersIcon, UsergroupIcon, SecuredIcon, NotificationIcon, LogoutIcon, ShopIcon, ChevronDownIcon, CheckIcon, EditIcon } from 'tdesign-icons-vue-next';
import type { Combination } from './samples';
const props = defineProps<{ rows:(Combination & {photo?:string})[]; level:number; covered:boolean }>();
defineEmits<{open:[]}>();
const columns = [
  ...['颜色','尺寸','款式'].map((title,i)=>({title,colKey:'prop'+i,width:160})),
  {title:'供货价',colKey:'price'}, {title:'库存',colKey:'stock',width:100},
  {title:'规格编码',colKey:'code'}, {title:'操作',colKey:'op',width:68},
];
const names=['prop0','prop1','prop2'];
const span=computed(()=>({rowIndex,colIndex}:{rowIndex:number;colIndex:number})=>{
  if(colIndex>=2) return;
  const prefix=(n:number)=>props.rows[n]?.values.slice(0,colIndex+1).map(v=>v.id).join('/');
  if(prefix(rowIndex)===prefix(rowIndex-1)) return {rowspan:0,colspan:0};
  let rowspan=1;
  while(prefix(rowIndex+rowspan)===prefix(rowIndex))rowspan++;
  return {rowspan,colspan:1};
});
</script>

<template>
  <div class="admin-layout" :inert="covered">
    <header class="top-nav">
      <AdminBrand />
      <div class="workspace"><ShopIcon size="22px"/><div><b>供应链协同系统　<ChevronDownIcon /></b><small>供应链端</small></div></div>
      <div class="top-actions"><NotificationIcon size="20px"/><t-avatar size="small">赵</t-avatar>赵云　管理员　<LogoutIcon />退出登录</div>
    </header>
    <div class="admin-shell">
      <aside class="side-nav">
        <t-menu class="menu" value="finished" :expanded="['products']">
          <t-submenu title="商品管理" value="products"><template #icon><LayersIcon /></template>
            <t-menu-item value="finished">成品现货管理</t-menu-item>
            <t-menu-item value="accessory">配件管理</t-menu-item>
            <t-menu-item value="slab">大板管理</t-menu-item>
          </t-submenu>
          <t-menu-item value="supplier"><template #icon><UsergroupIcon/></template>供应商管理</t-menu-item>
          <t-submenu value="access" title="权限管理"><template #icon><SecuredIcon/></template></t-submenu>
        </t-menu>
      </aside>
      <main class="page">
        <nav><t-link>图文描述</t-link><t-link>基础信息</t-link><t-link theme="primary">销售信息</t-link></nav>
        <section>
          <div class="heading">
            <h2>销售信息</h2>
            <t-button theme="primary" variant="outline" @click="$emit('open')"><template #icon><EditIcon /></template>编辑规格</t-button>
          </div>
          <t-base-table row-key="key" :data="rows" :columns="columns" bordered :rowspan-and-colspan="span">
            <template v-for="(name,i) in names" :key="name" #[name]="{row}">
              <div class="property"><img v-if="level===i+1 && row.photo" :src="row.photo" alt=""/>{{row.values[i].text}}</div>
            </template>
            <template #price><t-input value="1000.00" readonly/></template>
            <template #stock><t-input value="1" readonly/></template>
            <template #code="{rowIndex}"><t-input :value="'YG-00'+(rowIndex+1)" readonly/></template>
            <template #op><t-link theme="danger" disabled>删除</t-link></template>
          </t-base-table>
          <footer><t-button variant="outline" disabled>批量填写</t-button><t-button variant="outline" @click="$emit('open')">编辑规格</t-button></footer>
        </section>
        <footer><t-button disabled><template #icon><CheckIcon/></template>确认保存</t-button><t-button theme="default" disabled>取消</t-button></footer>
      </main>
    </div>
  </div>
</template>
<style scoped>
.workspace,.property,.heading,footer,nav {display:flex;align-items:center;gap:var(--td-comp-margin-m)}
.workspace {margin-left:var(--td-comp-margin-xxl);padding-left:var(--td-comp-paddingLR-xl);border-left:1px solid var(--td-component-border)}
.workspace b,h2{font:var(--td-font-title-medium);color:var(--td-text-color-primary)}
.workspace small {display:block;font:var(--td-font-body-small)}
.workspace > svg {color:var(--td-brand-color)}
main.page {display:flex;flex-direction:column;gap:var(--td-comp-margin-m)}
main > * {background:var(--td-bg-color-container);padding:var(--td-comp-paddingTB-xl) var(--td-comp-paddingLR-xl);border-radius:var(--td-radius-medium)}
section{flex:1}
.property{min-height:48px}
.heading{justify-content:space-between;margin-bottom:var(--td-comp-margin-xl)}
.property img{width:40px;height:40px;object-fit:cover;border-radius:var(--td-radius-medium)}
section footer{margin-top:var(--td-comp-margin-xl)}
main > footer {justify-content:center}
nav{gap:var(--td-comp-margin-xl)}
</style>
