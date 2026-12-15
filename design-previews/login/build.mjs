import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { build } from 'vite';

const here = fileURLToPath(new URL('.', import.meta.url));
const compact = process.argv.includes('--compact');
const airy = compact || process.argv.includes('--airy');
const sky = airy || process.argv.includes('--sky');
const output = compact ? 'review/20.html' : airy ? 'review/19.html' : sky ? 'review/18.html' : 'review/preview.html';
const result = await build({
  mode: compact ? 'compact' : airy ? 'airy' : 'production',
  root: here, plugins: [vue()], configFile: false, logLevel: 'warn',
  resolve: { alias: { '@': fileURLToPath(new URL('../../src', import.meta.url)) } },
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    write: false, cssCodeSplit: false, reportCompressedSize: false,
    lib: { entry: here + (sky ? 'sky/main.ts' : 'main.ts'), name: 'LoginPreview', formats: ['iife'] },
  },
});
const files = (Array.isArray(result) ? result[0] : result).output;
const css = files.find(f => f.fileName.endsWith('.css'))?.source;
const js = files.find(f => f.type === 'chunk')?.code;
if (!js || !css) throw Error('缺少预览脚本或样式');
const doc = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
  + '<meta name="viewport" content="width=device-width,initial-scale=1">'
  + '<meta http-equiv="Content-Security-Policy" content="connect-src \'none\'; form-action \'none\'">'
  + '<title>装点猫管理后台 · 登录页设计预览</title><style>' + css.replace(/<\/style/gi, '<\\/style')
  + '</style></head><body><div id="app"></div><script>' + js.replace(/<\/script/gi, '<\\/script')
  + '</script></body></html>';
await mkdir(here + 'review', { recursive: true });
await writeFile(here + output, doc);
console.log(output, Math.round(doc.length / 1024), 'KB');
