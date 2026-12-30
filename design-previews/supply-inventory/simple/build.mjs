import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'

const here = fileURLToPath(new URL('.', import.meta.url))
const flows = process.argv.includes('--flows')
const combined = process.argv.includes('--combined')
const issue = process.argv.includes('--issue')
const transfer = process.argv.includes('--transfer')
const multi = process.argv.includes('--multi-transfer')
const options = process.argv.includes('--transfer-options')
const complete = process.argv.includes('--complete')
const incomingReview = process.argv.includes('--transfer-incoming')
const confirmPreview = incomingReview || process.argv.includes('--transfer-confirm')
const directory = options ? '../transfer-options' : confirmPreview ? '../transfer-confirm' : complete ? '../complete' : multi ? '../list-transfer-multi' : transfer ? '../list-transfer' : issue ? '../list-issue' : combined ? '../combined' : '.'
const outputFile = incomingReview ? 'review/incoming.html' : flows ? 'review/flows.html' : 'review/index.html'
const root = resolve(here, '../../..')
const read = (file) => readFile(resolve(here, file), 'utf8')
// Only presentation templates and styles are reused. Never initialise router, auth or a remote client.
const shell = new Map()
for (const name of ['AdminTopNav', 'AdminSideMenu']) {
  const original = await read('../../../src/components/' + name + '.vue')
  const replacement = await read(!flows && name === 'AdminSideMenu' ? 'InventorySide.ts' : '../' + name + '.ts')
  const source = original.replace(/<script setup lang="ts">[\s\S]*?<\/script>/,
    () => '<script setup lang="ts">\n' + replacement + '\n</script>')
  if (source === original || /services\/auth|useRouter/.test(source)) throw new Error('检查导航模板 ' + name)
  shell.set(resolve(here, name + '.vue'), source)
}
const bundle = await build({
  root, configFile: false, logLevel: 'warn',
  plugins: [{
    name: 'isolated-owner-preview', enforce: 'pre',
    resolveId(id) { if (shell.has(resolve(here,id))) return resolve(here,id) },
    load(id) { return shell.get(id) },
  }, vue()],
  resolve: { alias: { '@': resolve(root,'src') }, dedupe: ['vue','tdesign-vue-next','tdesign-icons-vue-next'] },
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    'import.meta.env.COMPLETE_INVENTORY': JSON.stringify(complete || confirmPreview),
    'import.meta.env.INCOMING_REVIEW': JSON.stringify(complete || incomingReview),
    'import.meta.env.CONFIRM_PREVIEW': JSON.stringify(confirmPreview),
  },
  build: { write:false, cssCodeSplit:false, reportCompressedSize:false,
    // Both final previews use the same issue, transfer entry and incoming confirmation components.
    lib: {entry: resolve(here,complete ? '../transfer-confirm' : directory,flows?'flows.ts':'main.ts'), name:'SupplyInventoryPreview', formats:['iife']} }
})
const output = (Array.isArray(bundle) ? bundle[0] : bundle).output
const css = output.find(i => i.fileName.endsWith('.css')).source
const js = output.find(i => i.type === 'chunk').code
const head = '<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8">'
  + '<meta name="viewport" content="width=device-width, initial-scale=1">'
  + '<meta http-equiv="Content-Security-Policy" content="connect-src \'none\';img-src data: blob:;font-src data:;object-src \'none\';base-uri \'none\'">'
await mkdir(resolve(here,directory,'review'),{recursive:true})
if (options) {
  // Two local review links share the same offline resources and list backdrop.
  const dir=resolve(here,directory,'review')
  await writeFile(resolve(dir,'options.css'),css)
  await writeFile(resolve(dir,'options.js'),js)
  for(const [key,title] of [['confirm','确认调拨'],['picker','添加调入地点']]) {
    const html=head+'<title>装点猫 · '+title+
      '</title><link rel="stylesheet" href="./options.css"></head><body data-dialog="'+key+
      '"><div id="app"></div><script src="./options.js"></script></body></html>'
    await writeFile(resolve(dir,key+'.html'),html)
    console.log('已生成独立预览 '+resolve(dir,key+'.html'))
  }
} else {
  const doc=head
    + '<title>装点猫 · 商品库存 · '+(incomingReview?'确认调拨 · 按调出地点汇总':confirmPreview?'调拨明细与库存变化':complete?'完整设计稿':multi?'多地点调拨':transfer?'列表调拨':issue?'列表出库':combined?'库存管理 01 与购买变更 02':flows?'货主与仓库':'库存列表')+'</title><style>' + css.replace(/<\/style/gi,'<\\/style')
    + '</style></head><body><div id="app"></div><script>' + js.replace(/<\/script/gi,'<\\/script')
    + '</script></body></html>'
  await writeFile(resolve(here,directory,outputFile), doc)
  console.log('已生成独立预览 '+resolve(here,directory,outputFile), (Buffer.byteLength(doc)/1024/1024).toFixed(1)+' MB')
}
