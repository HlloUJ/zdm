import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'node:path'
const root = fileURLToPath(new URL('.', import.meta.url))
const {output} = (await build({
  root, configFile: false, plugins: [vue()], logLevel: 'error',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: { write: false, cssCodeSplit: false, lib: {entry: path.join(root,'main.ts'), formats: ['iife'], name:'BasketReview'} }
}))[0]
const script = output.find(x => x.type === 'chunk').code
const style = output.find(x => x.fileName.endsWith('.css')).source
await mkdir(path.join(root, 'review'), {recursive:true})
await writeFile(path.join(root,'review/preview.html'), `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'">
<title>选品中心 · 选品清单</title><style>${style}</style></head>
<body><div id="app"></div><script>${script.replace(/<\/script/gi,'<\\/script')}</script></body></html>`)
