import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { build } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const sourceRoot = process.env.ZDM_DETAIL_SOURCE_ROOT ?? root;
const results = await build({
  root,
  configFile: false,
  logLevel: 'warn',
  plugins: [vue()],
  resolve: {
    alias: { '@': join(sourceRoot, 'src') },
    dedupe: ['vue', 'tdesign-vue-next', 'tdesign-icons-vue-next'],
  },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    write: false,
    cssCodeSplit: false,
    reportCompressedSize: false,
    lib: { entry: join(here, 'main.ts'), name: 'OrderDetail', formats: ['iife'], cssFileName: 'order-detail' },
  },
});

const output = (Array.isArray(results) ? results[0] : results).output;
const code = output.find((asset) => asset.type === 'chunk')?.code;
const css = output.find((asset) => asset.type === 'asset' && asset.fileName.endsWith('.css'))?.source;
if (!code || !css) throw new Error('订单详情预览资源生成不完整');

const html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
  + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>销售订单详情 · 第二轮 · 06–10</title>'
  + '<style>' + String(css).replace(/<\/style/gi, '<\\/style') + '</style></head><body><div id="app"></div>'
  + '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script></body></html>';
const review = join(here, 'review');
await mkdir(review, { recursive: true });
await writeFile(join(review, 'preview.html'), html);
console.log('已生成 review/preview.html');
