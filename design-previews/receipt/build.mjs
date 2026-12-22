import { build } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { mkdir, writeFile, copyFile, readFile } from 'node:fs/promises';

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
for(const name of ['index.html','01.html']) await copyFile(resolve(here,'index.html'),resolve(review,name));

const template=await readFile(resolve(here,'index.html'),'utf8');
for(const count of [1,10]) {
  await writeFile(resolve(review,'01-'+count+'.html'),template.replace('data-plan="1"','data-plan="1" data-count="'+count+'"'));
}
