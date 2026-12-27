// Render the actual app navigation templates without a router, login or HTTP client.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'vite';
import vue from '@vitejs/plugin-vue';

const dir = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(dir, '../..');
const read = file => readFile(resolve(dir, file), 'utf8');
const local = new Map();
for (const name of ['AdminTopNav', 'AdminSideMenu']) {
  const template = await read('../../src/components/' + name + '.vue');
  const script = await read(name === 'AdminTopNav' ? '../pricing-logs/AdminTopNav.ts' : 'AdminSideMenu.ts');
  const component = template.replace(/<script setup lang="ts">[\s\S]*?<\/script>/,
    () => '<script setup lang="ts">\n' + script + '\n</script>');
  if (component === template || /services\/auth|useRouter/.test(component)) throw Error(name);
  local.set(resolve(dir, name + '.vue'), component);
}

const result = await build({
  configFile: false, root, logLevel: 'warn', mode: 'production',
  plugins: [{
    name: 'purchase-cost-preview', enforce: 'pre',
    resolveId(id) { if (local.has(resolve(dir, id))) return resolve(dir, id); },
    load(id) { return local.get(id); },
  }, vue()],
  resolve: {
    alias: { '@': resolve(root, 'src') },
    dedupe: ['vue', 'tdesign-vue-next', 'tdesign-icons-vue-next'],
  },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    write: false, cssCodeSplit: false, reportCompressedSize: false,
    lib: { entry: resolve(dir, 'entry.ts'), name: 'CostPreview', formats: ['iife'] },
  },
});
const output = (Array.isArray(result) ? result[0] : result).output;
const css = output.find(file => file.fileName.endsWith('.css')).source;
const js = output.find(file => file.type === 'chunk').code;
const html = (await read('../pricing-logs/page.html')).replace('定价操作日志', '采购成本价')
  .replace('/* PREVIEW_STYLES */', () => css.replace(/<\/style/gi, '<\\/style'))
  .replace('/* PREVIEW_APP */', () => js.replace(/<\/script/gi, '<\\/script'));
await mkdir(resolve(dir, 'review'), { recursive: true });
await writeFile(resolve(dir, 'review/index.html'), html);
console.log('已生成单文件离线预览 review/index.html');
