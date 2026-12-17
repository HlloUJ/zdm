import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const file = name => fileURLToPath(new URL('review/'+name,import.meta.url));
const browser = await chromium.launch({headless:true});
const errors = [];
try {
  const page = await browser.newPage({viewport:{width:1745,height:860},deviceScaleFactor:1,locale:'zh-CN',reducedMotion:'reduce'});
  page.setDefaultTimeout(3500);
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
  page.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url())});
  page.on('console',e=>{if(e.type()==='error') errors.push(e.text().slice(0,130))});
  await page.context().setOffline(true);
  const open = async (suffix='')=>{
    await page.goto('about:blank');
    await page.goto(new URL('review/index.html'+suffix,import.meta.url).href);
    await page.locator('.guide').waitFor();
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('image')].map(e=>{
        const im=new Image(); im.src=e.href.baseVal; return im.decode();
      }));
    });
  };
  const guide = page.locator('.guide');
  for(let n=1;n<=5;n++){
    await open('?capture#'+n);

    await page.locator('.v'+n).waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:file('0'+n+'.png'),animations:'disabled'});
    await guide.screenshot({path:file('0'+n+'-form.png'),animations:'disabled'});
    console.log(n, await guide.boundingBox());
  }
  await open();
  for(let n=1;n<=5;n++){
    await page.locator('nav label').nth(n-1).click();
    await page.mouse.move(0,0);
    await page.locator('.v'+n).waitFor();
    const actual = await guide.screenshot({animations:'disabled'});
    assert(actual.equals(await readFile(file('0'+n+'-form.png'))),'form mismatch '+n);
    for (const width of [1280,1024,1745]) {
      await page.setViewportSize({width,height:860});
      const outside=await guide.evaluate(el=>[...el.querySelectorAll('input,button,.kind')].filter(i=>{
        const r=i.getBoundingClientRect(),b=el.getBoundingClientRect();
        return r.right>b.right+1||r.left<b.left-1||r.bottom>b.bottom+1;
      }).length);
      assert.equal(outside,0,'overflow '+n+' '+width);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    const inputs = guide.locator('input');
    const pick=async i=>{
      if(n===3 || n===5) await guide.locator('button[aria-pressed],button[aria-expanded]').nth(i).click();
      if(n===4) await guide.getByText(['成品','配件','大板'][i]+'指导价',{exact:true}).first().click();
      return inputs.nth(n<3?i:0);
    };
    const first = await pick(0);
    assert.equal(await first.inputValue(),'5.00');
    await first.fill('0.50');
    await guide.locator('[data-save="0"]').click();
    await guide.getByText('价格系数不能小于1.00').first().waitFor();
    await first.fill('4.25');
    await guide.getByText('¥425.00',{exact:true}).first().waitFor();
    await guide.locator('[data-save="0"]').click();
    await page.getByText('成品指导价已模拟保存').waitFor();
    assert.equal(await (await pick(1)).inputValue(),'2.50');
    assert.equal(await (await pick(2)).inputValue(),'3.00');
    assert.equal(await (await pick(0)).inputValue(),'4.25');
    await page.getByText('成品指导价已模拟保存').waitFor({state:'hidden',timeout:6000});
    console.log('verified',n);
  }
  assert.deepEqual(errors,[]);
  console.log(browser.version());
} finally { await browser.close(); }
