import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'

const here = fileURLToPath(new URL('.', import.meta.url))
const outputFile = 'review/dialog.html'
const root = resolve(here, '../../..')
const bundle = await build({
  root, configFile: false, logLevel: 'warn',
  plugins: [vue()],
  resolve: { alias: { '@': resolve(root,'src') }, dedupe: ['vue','tdesign-vue-next','tdesign-icons-vue-next'] },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: { write:false, cssCodeSplit:false, reportCompressedSize:false,
    lib: {entry: resolve(here,'entry.ts'), name:'ReceiptBoundaryDesign', formats:['iife']} }
})
const output = (Array.isArray(bundle) ? bundle[0] : bundle).output
const css = output.find(i => i.fileName.endsWith('.css')).source
const js = output.find(i => i.type === 'chunk').code
const doc = '<!doctype html><html lang="zh-CN" data-boundary="11B"><head><meta charset="UTF-8">'
  + '<meta name="viewport" content="width=device-width, initial-scale=1">'
  + '<meta http-equiv="Content-Security-Policy" content="connect-src \'none\';img-src data: blob:;font-src data:;object-src \'none\';base-uri \'none\'">'
  + '<title>装点猫 · 入库弹框 · 11B 列表</title><style>' + css.replace(/<\/style/gi,'<\\/style')
  + '</style></head><body><div id="app"></div><script>' + js.replace(/<\/script/gi,'<\\/script')
  + '</script></body></html>'
await mkdir(resolve(here,'review'),{recursive:true})
await writeFile(resolve(here,outputFile), doc)
console.log('已生成独立预览 '+outputFile, (Buffer.byteLength(doc)/1024/1024).toFixed(1)+' MB')
