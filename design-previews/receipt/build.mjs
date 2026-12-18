import { build } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { mkdir, writeFile, copyFile } from 'node:fs/promises';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');
const review = resolve(here, 'review');
await mkdir(review, {recursive:true});
// 插槽和模拟事件只在编译预览时加入，业务文件保持原样。
const demo = {
  name: 'receipt-preview-only', enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/src/pages/order/prototype/SalesOrderList.vue')) return;
    const output = code
      .replace('</article>', '<slot name="receipt" :order="order" /></article>')
      .replace('const emit = defineEmits<{', 'const emit = defineEmits<{ receipt: [id: string];')
      .replace('if (option.value === \'edit\'', "if (option.value === 'receipt') emit('receipt', order.id); if (option.value === 'edit'");
    if (!output.includes("emit('receipt'") || !output.includes('slot name="receipt"')) throw Error('销售订单模板已变化');
    return output;
  }
};
await build({
  root, configFile:false, envDir:false, plugins:[demo,vue()], logLevel:'warn',
  resolve:{alias:{'@':resolve(root,'src')},dedupe:['vue','tdesign-vue-next']},
  define:{'process.env.NODE_ENV':'"production"'},
  build:{outDir:review, emptyOutDir:false, reportCompressedSize:false, cssCodeSplit:false,
    lib:{entry:resolve(here,'main.ts'),formats:['iife'],name:'ReceiptPreview',fileName:()=>'receipt.js',cssFileName:'receipt'}}
});
for (let i=1;i<=5;i++) {
  const no='0'+i;
  await writeFile(resolve(review,no+'.html'), `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${no} · 登记收款 · 模拟预览</title><link rel="stylesheet" href="receipt.css"></head>
<body data-plan="${i}"><div id="app"></div><script src="receipt.js"></script></body></html>`);
}
await copyFile(resolve(here,'index.html'),resolve(review,'index.html'));
