<template>
  <div v-if="selected === null" class="gallery">
    <div class="sheet">
      <div class="labels"><span>方案</span><span>标识细节 · 2 倍</span><span>顶栏实景 · 原尺寸</span></div>
      <article v-for="(name, i) in names" :key="name" :data-id="i" class="sample">
        <div class="caption"><b>{{ i ? '0' + i : '原版' }}</b>{{ name }}</div>
        <div class="enlarge">
          <Brand v-if="i" :version="i" />
          <div v-else class="before"><span>装</span>装点猫</div>
        </div>
        <div class="crop" inert>
          <div class="admin-layout"><MockTopNav :version="i" /></div>
        </div>
        <button class="pick" :aria-label="'查看' + name" @click="open(i)"></button>
      </article>
    </div>
    <p>点选任意一行看完整顶栏，按 ← → 比较，Esc 返回。门店和账号仅作展示。</p>
  </div>
  <template v-else>
    <div class="admin-layout context" inert>
      <MockTopNav :version="selected" />
      <div class="admin-shell">
        <aside class="side-nav">
          <div class="menu-title"><t-icon name="layers" size="20px"/>商品管理<t-icon name="chevron-up" /></div>
          <div v-for="(item,k) in menu" :key="item" class="item" :class="{ current: !k }">{{ item }}</div>
        </aside>
        <div class="page">
          <div class="list">
            <div class="tabs">
              <span v-for="title in tabs" :key="title">{{ title }}</span>
            </div>
            <div class="fields">
              <span>商品</span><span class="field">请输入商品名称/ID/编号</span>
              <span>商品分类</span><span class="field">请选择商品分类<t-icon name="chevron-down" /></span>
              <t-button theme="primary"><template #icon><t-icon name="search"/></template>查询</t-button>
              <t-button>重置</t-button>
            </div>
            <div class="actions">
              <t-button theme="primary"><template #icon><t-icon name="add"/></template>选品中心</t-button>
              <t-button theme="primary" disabled>批量上架</t-button>
              <t-button theme="primary" disabled>批量设置分类</t-button>
              <t-button theme="danger" disabled>批量删除</t-button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="controls">
      <t-button variant="outline" @click="open(null)">全部方案</t-button>
      <t-button variant="text" @click="step(-1)">上一版</t-button>
      <b>{{ selected ? '0' + selected : '原版' }} · {{ names[selected] }}</b>
      <t-button variant="text" @click="step(1)">下一版</t-button>
    </div>
  </template>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import Brand from './Brand.vue';
import MockTopNav from './MockTopNav.vue';
const names = ['现有样式','原标猫头','毛绒头像','探头招牌','蓝色线稿','扛锤半身'];
const menu = ['成品现货管理','配件管理','服务管理','组合套装管理'];
const tabs = ['全部（9）','仓库中（0）','已上架（9）','已售罄（0）','回收站（0）'];
function route() {
  const id = location.hash.slice(1);
  return /^[0-5]$/.test(id) ? Number(id) : null;
}
const selected = ref(route());
function open(i: number | null) {
  selected.value = i;
  location.replace('#' + (i ?? 'all'));
  window.scrollTo(0, 0);
}
const step = (d: number) => open(((selected.value ?? 0) + d + names.length) % names.length);
window.addEventListener('hashchange', () => { selected.value = route(); });
window.addEventListener('keydown', e => {
  if (e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.key === 'Escape') open(null);
  if (e.key === 'ArrowRight') step(1);
  if (e.key === 'ArrowLeft') step(-1);
  if (/^[0-5]$/.test(e.key)) open(Number(e.key));
});
</script>

<style>
html { overflow-y: auto; scrollbar-gutter: auto; }
.gallery { padding: 32px 0; min-width: 700px; }
.sheet { width: 700px; background: white; margin: 0 auto; }
.labels, .sample { display:grid; grid-template-columns: 122px 228px 350px; align-items: center; }
.labels { background: #edf2f8; color: #445a72; height: 38px; font: var(--td-font-mark-medium); }
.labels span { padding-left: 24px; }
.labels span:nth-child(2) { text-align:center; padding: 0; }
.sample { height: 114px; position: relative; border-bottom: 1px solid #e8edf3; }
.sample[data-id="0"] { background: #fafbfd; }
.caption { padding-left: 24px; font:var(--td-font-title-medium); color:#172e46; }
.caption b { display:block; color:#426c9e; font:var(--td-font-mark-medium); margin-bottom:4px; }
.sample[data-id="0"] .caption b { color:#788593; }
.enlarge { display: grid; place-items:center; }
.enlarge > * { transform: scale(2); }
.before { display:flex; align-items:center; gap:var(--td-comp-margin-s); font:var(--td-font-title-medium); color:var(--td-text-color-primary); }
.before span { display:grid; place-items:center; width:32px; height:32px; border-radius:4px; background:var(--td-brand-color); color:white; font:var(--td-font-title-small); }
.crop { overflow: hidden; border-left: 1px solid var(--td-component-border); }
.crop .admin-layout { min-height:0; width:1280px; }
.crop .top-nav { position:static !important; }
.pick { position:absolute; inset:0; cursor:pointer; background:transparent; border:0; }
.pick:hover, .pick:focus-visible { outline:2px solid var(--td-brand-color); outline-offset:-2px; }
.gallery p { margin:18px auto; width:700px; text-align:center; }
.context, .context > .admin-shell { min-width:1024px; min-height:0 !important; }
.context .side-nav { position:static; height:auto; padding:var(--td-comp-paddingTB-s) 0; }
.menu-title,.item { display:flex; gap:10px; margin:3px 8px; align-items:center; height:36px; padding-inline:16px; }
.menu-title { color:var(--td-text-color-primary); }
.menu-title .t-icon:last-child { margin-left:auto; }
.item { padding-left:44px; }
.current { background:var(--td-brand-color-light); color:var(--td-brand-color); border-radius:var(--td-radius-default); }
.list { padding:var(--td-comp-paddingLR-xxl); background:white; border-radius:var(--td-radius-medium); }
.tabs,.actions,.fields,.field,.controls { display:flex; align-items:center; }
.tabs { border-bottom:1px solid var(--td-component-border); }
.tabs span { padding:0 16px; height:48px; line-height:48px; }
.tabs span:first-child { color:var(--td-brand-color); border-bottom:3px solid; font:var(--td-font-mark-medium); line-height:48px; }
.fields { gap:12px; margin-block:24px; color:var(--td-text-color-primary); }
.field { width:min(27%,295px); height:32px; justify-content:space-between; padding-inline:8px; color:var(--td-text-color-placeholder); border:1px solid var(--td-border-level-2-color); border-radius:var(--td-radius-default); margin-right:20px; }
.fields .t-button:first-of-type { margin-left:auto; }
.actions { gap:var(--td-comp-margin-s); }
.controls { justify-content:center; gap:16px; padding:24px; color:#18395c; }
</style>
