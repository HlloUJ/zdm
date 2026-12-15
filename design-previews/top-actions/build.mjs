import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'vite';
import vue from '@vitejs/plugin-vue';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');
const read = file => readFile(resolve(here, file), 'utf8');
// Reuse the current top bar template and scoped styles, without bundling authentication or routing.
const source = await read('../../src/components/AdminTopNav.vue');
const heading = '<div class="identity-panel-heading">切换身份</div>';
if (!source.includes(heading) || !source.includes("overlayInnerClassName: 'zdm-identity-popup'")) {
  throw Error('请核对顶栏身份选择器结构');
}
const nav = source.replace(heading, '<PopupHeading :version="version" />')
  .replace("overlayInnerClassName: 'zdm-identity-popup'", "overlayInnerClassName: 'switch-demo switch-' + version")
  .replace("minWidth: '340px'", "minWidth: widths[version - 1] + 'px'")
  .replace(/<div class="top-actions">[\s\S]*?<\/header>/, '<div class="top-actions"><Actions :version="variant" :name="loginUser.name" :role="roleText" :loading="logoutIndicator" :disabled="loggingOut" @logout="handleLogout" /></div></header>')
  .replace(/<script setup lang="ts">[\s\S]*?<\/script>/, '<script setup lang="ts">\n' + "import Actions from './Actions.vue';\n" + (await read('../identity-popup/mock.ts'))
    .replace("from './PopupHeading.vue'", "from '../identity-popup/PopupHeading.vue'")
    .replace('version: number','version: number; variant: number')
    .replace('identitySelectorOpen = ref(true)','identitySelectorOpen = ref(false)') + '</script>');
if (!nav.includes('<Actions ') || /services\/auth|useRouter/.test(nav)) throw Error('预览不应包含业务脚本');
const mockFile = resolve(here, 'MockTopNav.vue');
const result = await build({
  root, configFile: false, logLevel: 'warn',
  plugins: [{
    name: 'local-actions-preview', enforce: 'pre',
    resolveId(id) { if (id === './MockTopNav.vue') return mockFile; },
    load(id) { if (id === mockFile) return nav; },
  }, vue()],
  resolve: { alias: { '@': resolve(root, 'src') }, dedupe: ['vue', 'tdesign-vue-next', 'tdesign-icons-vue-next'] },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: { write: false, cssCodeSplit: false, reportCompressedSize: false,
    lib: { entry: resolve(here, 'main.ts'), name: 'ActionsComparison', formats: ['iife'] } },
});
const files = (Array.isArray(result) ? result[0] : result).output;
const css = files.find(a => a.fileName.endsWith('.css')).source;
const js = files.find(a => a.type === 'chunk').code;
const doc = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'">
<title>装点猫 · 账号区设计</title>
<style>${css.replace(/<\/style/gi, '<\\/style')}</style></head>
<body><div id="app"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
await mkdir(resolve(here,'review'), {recursive:true});
await writeFile(resolve(here,'review/index.html'),doc);
