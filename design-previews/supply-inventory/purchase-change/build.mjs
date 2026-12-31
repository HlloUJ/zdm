import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'

const here = fileURLToPath(new URL('.', import.meta.url))
const root = resolve(here, '../../..')
const bundle = await build({
  root, configFile: false, logLevel: 'warn', plugins: [vue()],
  resolve: { alias: { '@': resolve(root, 'src') }, dedupe: ['vue', 'tdesign-vue-next'] },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    write: false, cssCodeSplit: false, reportCompressedSize: false,
    lib: { entry: resolve(here, 'main.ts'), name: 'PurchaseChangePreview', formats: ['iife'] }
  }
})
const output = (Array.isArray(bundle) ? bundle[0] : bundle).output
const css = output.find(item => item.fileName.endsWith('.css')).source
const js = output.find(item => item.type === 'chunk').code
const doc = `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="connect-src 'none';img-src data: blob:;font-src data:;object-src 'none';base-uri 'none'">
<title>装点猫 · 购买变更</title>
<style>${css.replaceAll('</style', '<\\/style')}</style></head>
<body><div id="app"></div><script>${js.replaceAll('</script', '<\\/script')}</script></body></html>`
await mkdir(resolve(here, 'review'), { recursive: true })
await writeFile(resolve(here, 'review/index.html'), doc)
console.log('购买变更专用预览', (Buffer.byteLength(doc) / 1024 / 1024).toFixed(1), 'MB')
