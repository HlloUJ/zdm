import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { build } from 'vite';
import vue from '@vitejs/plugin-vue';

const here = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(here, '../..');
const context = path.join(here, 'preview-context.ts');
const detailPriceModel = path.join(here, 'detailPriceModel.ts');
const result = await build({
  configFile: false,
  root: project,
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  plugins: [vue()],
  resolve: { alias: [
    { find: '@/services/auth', replacement: context },
    { find: '@/services/adminPermissions', replacement: context },
    { find: '@/composables/useSideMenuState', replacement: context },
    { find: '@/services/storeSelectionCenter', replacement: detailPriceModel },
    { find: '../selectionDetailModel', replacement: detailPriceModel },
    { find: '@', replacement: path.join(project, 'src') },
  ] },
  logLevel: 'warn',
  build: { write: false, lib: { entry: path.join(here, 'main.ts'), name: 'ZdmBundleHome', formats: ['iife'] },
    cssCodeSplit: false, reportCompressedSize: false },
});
const assets = (Array.isArray(result) ? result[0] : result).output;
const script = assets.find(asset => asset.type === 'chunk').code;
const style = assets.find(asset => asset.type === 'asset' && asset.fileName.endsWith('.css')).source;
const template = await readFile(path.join(here, 'standalone.html'), 'utf8');
const html = template.replace('/* compiled styles */', () => String(style))
  .replace('/* compiled script */', () => script.replace(/<\/script/gi, '<\\/script'));
await mkdir(path.join(here, 'review'), { recursive: true });
await writeFile(path.join(here, 'review/preview.html'), html);
console.log('已生成可离线打开的 review/preview.html');
