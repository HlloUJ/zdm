import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = new URL('./review/', import.meta.url);
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({viewport:{width:1280,height:773},locale:'zh-CN',deviceScaleFactor:1});
page.setDefaultTimeout(3500);
const issues = [];
page.on('pageerror',e=>issues.push(e.message));
page.on('request',r=>{ if (/^https?:/.test(r.url())) issues.push('external: '+r.url()) });
const frame=page.frameLocator('iframe');
const run=async(plan,level)=>{
  await page.goto(new URL('index.html#'+plan+'-'+level,root).href);
  await frame.locator('[data-plan="'+plan+'"] [data-level="'+level+'"]').waitFor();
  await page.waitForTimeout(340);
};
const slot = key=>frame.locator('[data-slot="'+key+'"]');
const sample = fileURLToPath(new URL('dialog-2.png',root));
const read = key=>slot(key).locator('img').getAttribute('src');
const fill = async key=>slot(key).locator('input').setInputFiles(sample);
const waitFilled = async key=>slot(key).locator('img').waitFor();
try {
  for(const p of [1,2,3,4,5]) {
    for(const l of [2,3]){
      await run(p,l);
      const boxes=await frame.locator('[data-slot]').evaluateAll(es=>es.map(el=>el.getAttribute('data-slot')));
      const pairs=['walnut/short','walnut/long','oak/short','oak/long'];
      assert.deepEqual(boxes.sort(),(l===2?pairs:pairs.flatMap(k=>[k+'/one',k+'/two'])).sort());
      const info=await frame.locator('.editor').evaluate(el=>{
        const body=el.querySelector('.body-scroll'),foot=el.querySelector('[data-save]');
        return {remaining:innerHeight-foot.getBoundingClientRect().bottom,scroll:body.scrollHeight-body.clientHeight,
          horizontal:el.scrollWidth-el.clientWidth, visible:[...el.querySelectorAll('[data-slot]')].filter(n=>n.getBoundingClientRect().bottom<=body.getBoundingClientRect().bottom+1).length}
      });
      console.log('0'+p+'-'+l,info);
      assert.ok(info.remaining>=0 && info.horizontal<2);
      const key=l===2?'oak/long':'oak/short/two';
      const stable=l===2?'walnut/long':'oak/short/one';
      const original=await read(stable);
      await fill(key);await waitFilled(key);
      assert.equal(await read(stable),original);
      await frame.locator('.spec-dialog-footer').getByText('重置').click();
      await slot(key).locator('.empty').waitFor();
      if(p===1 && l===3)await page.screenshot({path:fileURLToPath(new URL('compact.png',root))});
    }
  }
  await run(1,2);
  const key='walnut/short';
  const prev=await read(key);
  await slot(key).locator('.thumb').click();
  await frame.locator('.zdm-media-preview img').waitFor();
  await page.keyboard.press('Escape');
  await frame.locator('.zdm-media-preview img').waitFor({state:'hidden'});
  await slot(key).locator('.thumb').hover();
  const fileSelection=page.waitForEvent('filechooser');
  await frame.locator('.slot-actions').getByText('替换').first().click();
  await (await fileSelection).setFiles(sample);
  await slot(key).locator('img[src^="blob:"]').waitFor();
  assert.notEqual(await read(key),prev);
  await slot(key).locator('.thumb').hover();
  await frame.locator('.slot-actions:visible').getByText('删除').first().click();
  await slot(key).locator('.empty').waitFor();
  await frame.locator('.spec-dialog-footer').getByText('重置').click();
  await waitFilled(key);
  assert.equal(await read(key),prev);
  await fill('oak/long'); await waitFilled('oak/long');
  await frame.locator('[data-save]').click();
  await frame.locator('[data-save]').waitFor({state:'hidden'});
  assert.equal(await frame.locator('main .property img').count(),4);
  await frame.locator('main .heading button').click();
  await waitFilled('oak/long');
  await frame.locator('[data-group="2"] .t-checkbox').click();
  await frame.locator('[data-group="3"] .t-checkbox').click();
  await frame.locator('[data-level="3"]').waitFor();
  assert.equal(await frame.locator('[data-slot]').count(),8);
  await frame.locator('button[aria-label="新增尺寸"]').click();
  await frame.locator('[data-group="2"] input.t-input__inner').last().fill('1200mm');
  assert.equal(await frame.locator('[data-slot]').count(),12);
  await frame.locator('[data-group="2"] button[aria-label="删除1200mm"]').click();
  assert.equal(await frame.locator('[data-slot]').count(),8);
  await frame.locator('.spec-dialog-footer').getByText('取消').click();
  await frame.locator('main .heading button').click();
  await frame.locator('[data-level="2"]').waitFor();
  assert.equal(await frame.locator('[data-slot]').count(),4);
  await page.locator('button[data-level="3"]').click();
  await frame.locator('[data-level="3"]').waitFor();
  await page.locator('button[data-plan="3"]').click();
  await frame.locator('[data-plan="3"] [data-level="3"]').waitFor();
  assert.deepEqual(issues,[]);
  console.log('Preview interaction checks passed');
}finally{await browser.close()}
