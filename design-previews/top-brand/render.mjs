import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const out = name => fileURLToPath(new URL('review/'+name+'.png', import.meta.url));
async function compare(name, image) {
  assert(image.equals(await readFile(out(name))), name + ' 与定稿原图不一致');
}
const browser=await chromium.launch({headless:true});
try {
  for(const dpr of [2,1]){
    const page=await browser.newPage({viewport:{width:1280,height:860},deviceScaleFactor:dpr,locale:'zh-CN',reducedMotion:'reduce'});
    const issues=[];
    page.on('request', r=>{if(/^https?:/.test(r.url())) issues.push(r.url())});
    page.on('pageerror',e=>issues.push(e.message));
    page.on('console',e=>{if(e.type()==='error') issues.push(e.text().slice(0,128))});
    await page.context().setOffline(true);
    page.setDefaultTimeout(5000);
    await page.goto(new URL('review/index.html',import.meta.url).href);
    const ready=async()=>page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('image')].map(el=>{
        const img=new Image(); img.src=el.href.baseVal;return img.decode();
      }));
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    });
    await page.locator('.sheet').waitFor();
    await ready();
    await page.mouse.move(0,0);
    if(dpr===2) await compare('compare', await page.locator('.sheet').screenshot());
    for(const width of [1280,1024,1745]){
      await page.setViewportSize({width,height:860});
      await page.locator('.pick').first().click();
      let reference;
      for(let i=0;i<=5;i++) {
        if(i) await page.keyboard.press('ArrowRight');
        const bar=page.locator('.context .top-nav');
        await bar.locator(i ? '.mark-'+i : '.brand-logo').waitFor();
        await ready();
        const metrics=await bar.evaluate(el=>{
          const box=s=>{const {x,y,width,height}=el.querySelector(s).getBoundingClientRect();return [x,y,width,height]};
          return [el.offsetHeight,box('.brand'),box('.identity-context'),box('.identity-toggle'),box('.top-actions'),box('.identity-name')];
        });
        if (i===0) reference=metrics;
        if (width===1280 && !i) console.log(dpr,metrics);
        assert.equal(metrics[0],64);
        assert.equal(metrics[1][2],88);
        assert.equal(await bar.locator('svg.identity-toggle').count(),1);
        if (i === 5) {
          const clear = await bar.evaluate(el => {
            const range = document.createRange();
            range.selectNodeContents(el.querySelector('.lockup span'));
            return range.getBoundingClientRect().left - el.querySelector('.worker').getBoundingClientRect().right;
          });
          assert(clear >= 1, '锤子离文字过近');
        }
        assert.deepEqual(metrics,reference);
        assert.equal((await bar.locator('.identity-name').first().innerText()).trim(),'赵云的01号门店');
        if (width===1280 && dpr===2 && i) {
          await compare('0'+i, await page.screenshot({clip:{x:0,y:0,width,height:224}}));
          await compare('brand-0'+i, await page.screenshot({clip:{x:0,y:0,width:350,height:64}}));
        }
      }
      await page.keyboard.press('ArrowLeft');
      await page.locator('.context .mark-4').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.sheet').waitFor();
    }
    console.log('DPR',dpr,'issues',issues.slice(0,2));
    assert.deepEqual(issues,[]);
    await page.close();
  }
  console.log(browser.version());
}finally{await browser.close()}
