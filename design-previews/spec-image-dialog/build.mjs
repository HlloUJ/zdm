import { build } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { copyFile, mkdir } from 'node:fs/promises';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');
const review = resolve(here, 'review');
await mkdir(review, { recursive: true });
await build({
  root, configFile: false, envDir: false, publicDir: false, plugins: [vue()],
  resolve: { alias: { '@': resolve(root, 'src') }, dedupe: ['vue', 'tdesign-vue-next'] },
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: review, emptyOutDir: false, reportCompressedSize: false, cssCodeSplit: false,
    lib: { entry: resolve(here, 'main.ts'), formats: ['iife'], name: 'SpecPreview',
      fileName: () => 'spec.js', cssFileName: 'spec' }
  }
});
for (const file of ['index.html', 'dialog.html']) await copyFile(resolve(here, file), resolve(review, file));
