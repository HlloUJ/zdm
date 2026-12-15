import { legacyAccount } from '../top-brand/legacy-account.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'vite';
import vue from '@vitejs/plugin-vue';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');
const read = file => readFile(resolve(here, file), 'utf8');
// Reuse the current top bar template and scoped styles, without bundling authentication or routing.
const source = legacyAccount(await read('../../src/components/AdminTopNav.vue'));
const heading = '<div class="identity-panel-heading"><SwapIcon aria-hidden="true" />切换身份</div>';
if (!source.includes(heading) || !source.includes("overlayInnerClassName: 'zdm-identity-popup'")) {
  throw Error('请核对顶栏身份选择器结构');
}
const nav = source.replace(heading, '<PopupHeading v-if="version !== 4" :version="version" /><template v-else>' + heading + '</template>')
  .replace("overlayInnerClassName: 'zdm-identity-popup'", "overlayInnerClassName: version === 4 ? 'zdm-identity-popup' : 'switch-demo switch-' + version")
  .replace("minWidth: '316px'", "minWidth: widths[version - 1] + 'px'")
  .replace(/<script setup lang="ts">[\s\S]*?<\/script>/, '<script setup lang="ts">\n' + await read('mock.ts') + '</script>');
if (/services\/auth|useRouter/.test(nav)) throw Error('预览不应包含业务脚本');
const mockFile = resolve(here, 'MockTopNav.vue');
const result = await build({
  root, configFile: false, logLevel: 'warn',
  plugins: [{
    name: 'local-identity-preview', enforce: 'pre',
    resolveId(id) { if (id === './MockTopNav.vue') return mockFile; },
    load(id) { if (id === mockFile) return nav; },
  }, vue()],
  resolve: { alias: { '@': resolve(root, 'src') }, dedupe: ['vue', 'tdesign-vue-next', 'tdesign-icons-vue-next'] },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: { write: false, cssCodeSplit: false, reportCompressedSize: false,
    lib: { entry: resolve(here, 'main.ts'), name: 'SwitchComparison', formats: ['iife'] } },
});
const files = (Array.isArray(result) ? result[0] : result).output;
const css = files.find(a => a.fileName.endsWith('.css')).source;
const js = files.find(a => a.type === 'chunk').code;
const doc = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'">
<title>装点猫 · 切换身份设计</title>
<style>${css.replace(/<\/style/gi, '<\\/style')}</style></head>
<body><div id="app"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
await mkdir(resolve(here,'review'), {recursive:true});
await writeFile(resolve(here,'review/index.html'),doc);
await writeFile(resolve(here,'review/compare.html'), await read('compare.html'));
