import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const review = new URL('./review/',import.meta.url);
const browser = await chromium.launch({headless:true});
const page = await browser.newPage({viewport:{width:1440,height:960},deviceScaleFactor:1,locale:'zh-CN'});
const errors = [];
page.on('pageerror',e=>{errors.push(e.message); console.error(e.message)});
page.on('console',m=>{if(['warning','error'].includes(m.type))console.log(m.text().slice(0,160))});
const visible = async (target)=>{await target.waitFor({state:'visible',timeout:4500})};
const wait = async () => {
  await visible(page.locator('[data-save]'));
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(img=>img.decode()));});
  await page.waitForTimeout(380);
};
const url = (p,l)=>new URL('dialog.html?plan='+p+'&level='+l,review).href;
const image = (file)=>fileURLToPath(new URL(file,review));
const dims=async()=>page.evaluate(()=>{
  const dialog=document.querySelector('.zdm-admin-dialog');
  const r=dialog.getBoundingClientRect();
  const body=document.querySelector('.body-scroll');
  return {size:[r.x,r.y,r.width,r.height].map(Math.round),overflow:body.scrollHeight-body.clientHeight,
    columns:[...document.querySelectorAll('.panel th')].map(e=>e.innerText),slots:body.querySelectorAll('[data-slot]').length,
    separate:body.querySelectorAll('[data-slot][data-filled="true"]').length,
    clipped:[...dialog.querySelectorAll('.panel,.body-scroll,.t-table__content,.spec-group,.t-dialog__body')].filter(el=>el.scrollWidth>el.clientWidth+2||el.scrollHeight>el.clientHeight+2).map(el=>el.className)};
});
try {
  console.log('Chromium', browser.version());
  for(const p of [1,2,3,4,5]){
    for(const l of [2,3]){
      await page.goto(url(p,l));await wait();
      const r=await dims();console.log(p,l,JSON.stringify(r));
      await page.screenshot({path:image('0'+p+'-'+l+'.png'),animations:'disabled'});
      if(p<=2)await page.locator('.zdm-admin-dialog').first().screenshot({path:image((p===1?'dialog-':'split-')+l+'.png'),animations:'disabled'});
      assert.equal(r.slots,l===2?4:8);
    }
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close()}
