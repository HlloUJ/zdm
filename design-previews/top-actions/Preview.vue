<template>
  <main v-if="!version" class="overview">
    <h1>右上角账号区</h1>
    <article v-for="(item, i) in names" :key="item">
      <span><b>0{{ i+1 }}</b>{{ item }}</span>
      <div class="bar"><Actions :version="i+1" name="赵云" role="管理员" :loading="false" :disabled="false" /></div>
      <button class="choose" :aria-label="'查看'+item" @click="show(i+1)"></button>
    </article>
  </main>
  <div v-else class="admin-layout scene">
    <MockTopNav :key="version" :version="4" :variant="version" />
    <div class="admin-shell" inert>
      <aside class="side-nav">
        <template v-for="(items, i) in menu" :key="i">
          <div class="group">
            <t-icon :name="i ? 'layers' : 'users'" />{{ items[0] }}<t-icon name="chevron-up" />
          </div>
          <div v-for="item in items.slice(1)" :key="item" class="item" :class="{ active: item === '租户管理' }">
            {{ item }}<t-icon v-if="item.endsWith('基础数据') && !item.startsWith('门店')" name="chevron-up" />
          </div>
        </template>
      </aside>
      <main class="page">
        <section>
          <h3>租户管理</h3>
          <div class="query">
            租户名称<div class="input">请输入租户名称</div>
            联系电话<div class="input">请输入联系电话</div>
            <t-button><template #icon><t-icon name="search" /></template>查询</t-button>
            <t-button theme="default"><template #icon><t-icon name="refresh" /></template>重置</t-button>
          </div>
          <div class="row"><span>租户名称</span><span>联系人</span><span>联系电话</span><span>开通业务</span><span>操作</span></div>
          <div class="row" v-for="(name, i) in ['租户 01','租户 02']" :key="name">
            <span>{{ name }}</span><span>{{ i ? '赵云' : '张飞' }}</span><span>{{ i ? '159****0001' : '136****1756' }}</span>
            <span>城市合伙人</span><span>设置开通业务　编辑　归档</span>
          </div>
        </section>
      </main>
    </div>
    <nav aria-label="设计方案">
      <a href="#0">总览</a>
      <t-button v-for="(name, i) in names" :key="name" :theme="version === i+1 ? 'primary' : 'default'"
        :variant="version === i+1 ? 'base' : 'text'" @click="show(i+1)">0{{ i+1 }}　{{ name }}</t-button>
    </nav>
  </div>
</template>

<script setup lang="ts">
import { ref, onUnmounted } from 'vue';
import Actions from './Actions.vue';
import MockTopNav from './MockTopNav.vue';
const names = ['蓝签分栏','城市工牌','深蓝操作条','暖金角色牌','猫爪姓名牌'];
const read = () => Number(location.hash.slice(1)) || 0;
const version = ref(read() >= 0 && read() <= 5 ? read() : 0);
const show = (i: number) => { location.hash = String(i); };
const change = () => { if ([0,1,2,3,4,5].includes(read())) version.value = read(); };
const key = (e: KeyboardEvent) => { if (/^[0-5]$/.test(e.key)) show(Number(e.key)); };
window.addEventListener('hashchange',change);
window.addEventListener('keydown',key);
onUnmounted(() => { window.removeEventListener('hashchange',change); window.removeEventListener('keydown',key); });
</script>

<style scoped>
.overview { width:600px; padding:20px 24px 24px; margin:0 auto; background:#eef2f8; color:#183052; }
h1 { font:var(--td-font-title-large); margin:0 0 18px; }
article { position:relative; display:grid; grid-template-columns:158px 1fr; align-items:center; border-radius:9px; overflow:hidden; }
article + article { margin-top:12px; }
article > span { align-self:stretch; background:#f8faff; display:flex; align-items:center; gap:12px; padding-left:18px; font:var(--td-font-mark-medium); }
article b { color:var(--td-brand-color); }
.bar { display:flex; justify-content:flex-end; align-items:center; padding-right:24px; background:white; height:64px; }
.choose { position:absolute; inset:0; cursor:pointer; background:transparent; border:none; border-radius:9px; }
.choose:hover,.choose:focus-visible { outline:2px solid var(--td-brand-color); outline-offset:-2px; }

.scene { min-width:1024px; }
.group,.item,nav,.query,.row,.input { display:flex; align-items:center; }
.group,.item { color:var(--td-text-color-primary); height:38px; margin:3px 8px; padding-inline:16px; gap:10px; }
.group { margin-top:12px; }
.group .t-icon:last-child,.item .t-icon { margin-left:auto; }
.item { padding-left:45px; color:var(--td-text-color-secondary); }
.active { background:var(--td-brand-color-light); color:var(--td-brand-color); border-radius:var(--td-radius-default); }
section,nav { background:white; border-radius:var(--td-radius-large); }
section { padding:24px; height:420px; }
h3 { color:var(--td-text-color-primary); font:var(--td-font-title-medium); margin:0; }
.query { gap:12px; margin:48px 0 84px; color:var(--td-text-color-primary); }
.input { width:24%; padding:5px 8px; color:var(--td-text-color-placeholder); border:1px solid var(--td-component-border); border-radius:var(--td-radius-default); }
.query .t-button:first-of-type { margin-left:auto; }
.row { height:48px; border-bottom:1px solid var(--td-component-border); }
.row span { flex:1; }
.row span:last-child { flex:1.35; color:var(--td-brand-color); }
nav a { color:var(--td-text-color-secondary); padding:0 14px; white-space:nowrap; text-decoration:none; border-right:1px solid var(--td-component-border); }
nav a:hover { color:var(--td-brand-color); }
nav { position:fixed; bottom:24px; left:50%; transform:translateX(-50%); gap:4px; padding:8px; box-shadow:var(--td-shadow-2); }
</style>
