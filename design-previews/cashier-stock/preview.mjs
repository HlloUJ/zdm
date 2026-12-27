// Standalone mock checkout. Uses no Vite server, environment files or API credentials.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'vite';
import vue from '@vitejs/plugin-vue';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');
const result = await build({
  root, configFile: false, envDir: false, publicDir: false, logLevel: 'warn',
  plugins: [vue()],
  resolve: { alias: { '@': resolve(root, 'src') }, dedupe: ['vue', 'tdesign-vue-next', 'tdesign-icons-vue-next'] },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    write: false, cssCodeSplit: false, reportCompressedSize: false,
    lib: { entry: resolve(here, 'main.ts'), name: 'CashierStockPreview', formats: ['iife'] },
  },
});
const files = (Array.isArray(result) ? result[0] : result).output;
const css = files.find(file => file.fileName.endsWith('.css'))?.source;
const js = files.find(file => file.type === 'chunk')?.code;
if (!css || !js) throw new Error('收银台预览构建缺少资源');
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<title>收银台 · 规格与可售数提示 · 设计稿 02</title>
<style>${String(css).replace(/<\/style/gi, '<\\/style')}</style></head>
<body><div id="app"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
await mkdir(resolve(here, 'review'), { recursive: true });
await writeFile(resolve(here, 'review/index.html'), html);
console.log('收银台设计稿 02 → review/index.html');
