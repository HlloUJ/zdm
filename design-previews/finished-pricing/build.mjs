import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'vite';
import vue from '@vitejs/plugin-vue';

const looks = process.argv.includes('--looks');
const sheet = looks || process.argv.includes('--sheet');
const dir = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(dir, '../..');
const read = file => readFile(resolve(dir, file), 'utf8');
// Render the production shell with a read-only supply-chain identity and no session or router.
const local = new Map();
for (const name of ['AdminTopNav', 'AdminSideMenu']) {
  const template = await read('../../src/components/' + name + '.vue');
  const script = await read(name + '.ts');
  const component = template.replace(/<script setup lang="ts">[\s\S]*?<\/script>/,
    () => '<script setup lang="ts">\n' + script + '\n</script>');
  if (component === template || /services\/auth|useRouter/.test(component)) throw Error(name);
  local.set(resolve(dir, name + '.vue'), component);
}

const result = await build({
  configFile: false, root, logLevel: 'warn', mode: looks ? 'looks' : 'production',
  plugins: [{
    name: 'pricing-review-shell', enforce: 'pre',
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
    lib: { entry: resolve(dir, sheet ? 'sheet-entry.ts' : 'main.ts'), name: 'PricingPreview', formats: ['iife'] },
  },
});
const output = (Array.isArray(result) ? result[0] : result).output;
const css = output.find(file => file.fileName.endsWith('.css')).source;
const js = output.find(file => file.type === 'chunk').code;
const html = (await read('page.html'))
  .replace('五版设计预览', looks ? '表格样式对比' : sheet ? '规格平铺 · 06 设计预览' : '五版设计预览')
  .replace('/* PREVIEW_STYLES */', () => css.replace(/<\/style/gi, '<\\/style'))
  .replace('/* PREVIEW_APP */', () => js.replace(/<\/script/gi, '<\\/script'));
await mkdir(resolve(dir, 'review'), { recursive: true });
const outputName = looks ? 'review/looks.html' : sheet ? 'review/06.html' : 'review/index.html';
await writeFile(resolve(dir, outputName), html);
console.log('已生成独立预览', outputName);
if (looks) {
  const selected = html.replace('表格样式对比', '07 轻线留白')
    .replace('<div id="app">', '<div id="app" data-preview="07">');
  await writeFile(resolve(dir, 'review/07.html'), selected);
  const details = selected.replace('07 轻线留白', '07 商品详情对比')
    .replace('data-preview="07"', 'data-preview="07" data-details');
  await writeFile(resolve(dir, 'review/details.html'), details);
  const adaptive = details.replace('07 商品详情对比', '07 商品详情 · 分类属性')
    .replace('data-details>', 'data-details="adaptive">');
  await writeFile(resolve(dir, 'review/adaptive.html'), adaptive);
  console.log('已生成独立预览', 'review/07.html', 'review/details.html', 'review/adaptive.html');
}
