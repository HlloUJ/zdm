import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import {readFile} from 'node:fs/promises';
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage({viewport:{width:1280,height:860},deviceScaleFactor:1,locale:'zh-CN',reducedMotion:'reduce'});
 const errors=[];
 page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
 page.on('console',m=>{if(m.type()==='error') {console.error(m.text().slice(0,160));errors.push(m.text())}});
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
 await page.context().setOffline(true);
 page.setDefaultTimeout(3500);
 await page.goto(new URL('review/index.html',import.meta.url).href);
 await page.evaluate(()=>document.fonts.ready);
 const sample=page.locator('.sample');
 const click=text=>page.getByText(text,{exact:true}).first().click();
 const shot=async(i)=>{
   const file=fileURLToPath(new URL('review/0'+i+'.png',import.meta.url));
   const bytes=await page.locator('article').screenshot({animations:'disabled',...(!process.argv.includes('--check')?{path:file}:{})});
   if(process.argv.includes('--check'))assert(bytes.equals(await readFile(file)),file);
 };
 for(let i=1;i<=5;i++){
   await page.locator('nav button').nth(i-1).click();
   await click('处理中');
   assert.equal(await sample.count(),2);
   await shot(i);
   assert.match(await sample.first().innerText(),/恢复/);
   assert.match(await sample.last().innerText(),/无需等待/);
   for (let j=0;j<2;j++) {
     const details=sample.nth(j).locator('summary');
     await details.click();
     assert.match(await sample.nth(j).innerText(),/备份/);
     await details.click();
   }
   for(const [label,expected] of [['已完成','无需其他操作'],['需核查','人工核查']]){
     await click(label);assert((await sample.last().innerText()).includes(expected));
   }
   await click('处理中');
 }
 const active=page.locator('.t-dialog__ctx:visible .t-dialog:visible');
 await click('模拟删除流程');
 await active.getByText('取消',{exact:true}).click();
 await active.waitFor({state:'hidden'});
 await click('模拟删除流程');
 await active.getByText('确认彻底删除',{exact:true}).click();
 await page.locator('.t-dialog__ctx:visible').getByText('门店“12312”已删除',{exact:true}).waitFor();
 await page.keyboard.press('Escape');
 await active.first().waitFor({state:'hidden'});
 await click('取消');
 await click('重新查看确认弹窗');
 await sample.last().locator('.t-dialog__close').click();
 await click('重新查看结果弹窗');
 for (const width of [1745,1100,390]){
   await page.setViewportSize({width,height:860});
   for(let i=0;i<5;i++){
     await page.locator('nav button').nth(i).click();
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.notice,.sample')].every(e=>e.scrollWidth<=e.clientWidth+1)),'overflow '+width+' '+i);
   }
 }
 assert.deepEqual(errors,[]);
 console.log('5 pairs, 3 result states, details, simulated flow and widths passed',browser.version());
}finally{await browser.close()}
