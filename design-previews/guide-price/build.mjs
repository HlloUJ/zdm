import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'vite';
import vue from '@vitejs/plugin-vue';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');
const read = name => readFile(resolve(here, name), 'utf8');
// Preserve the real navigation templates and styles but exclude authentication, routing and HTTP.
const mocks = new Map();
for (const name of ['AdminTopNav','AdminSideMenu']) {
  const component = await read('../../src/components/'+ name +'.vue');
  const script = await read(name + '.ts');
  const source = component.replace(/<script setup lang="ts">[\s\S]*?<\/script>/,
    () => '<script setup lang="ts">\n'+script+'\n</script>');
  if (/services\/auth|useRouter/.test(source)) throw Error(name);
  mocks.set(resolve(here, name+'.vue'),source);
}
const result = await build({
  root, configFile:false, logLevel:'warn',
  plugins:[{
    name:'guide-preview-shell', enforce:'pre',
    resolveId(id) { if (mocks.has(resolve(here,id))) return resolve(here,id); },
    load(id) { return mocks.get(id); }
  },vue()],
  resolve:{alias:{'@':resolve(root,'src')},dedupe:['vue','tdesign-vue-next','tdesign-icons-vue-next']},
  define:{'process.env.NODE_ENV':JSON.stringify('production')},
  build:{write:false,cssCodeSplit:false,reportCompressedSize:false,
    lib:{entry:resolve(here,'main.ts'),name:'GuidePreview',formats:['iife']}}
});
const files = (Array.isArray(result) ? result[0] : result).output;
const css = files.find(a=>a.fileName.endsWith('.css')).source;
const js = files.find(a=>a.type==='chunk').code;
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'">
<title>指导价设置 · 五版设计预览</title>
<style>${css.replace(/<\/style/gi, '<\\/style')}</style></head>
<body><div id="app"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
await mkdir(resolve(here,'review'),{recursive:true});
await writeFile(resolve(here,'review/index.html'),html);
