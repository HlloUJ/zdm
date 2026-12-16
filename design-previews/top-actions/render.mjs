import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
const output = n=>resolve(here,'review',n);
async function compare(file, bytes) {
  assert(bytes.equals(await readFile(file)), file + ' 与定稿不一致');
}
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:1424,height:860},deviceScaleFactor:2,locale:'zh-CN',reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url())});
  page.on('console',e=>{if(e.type()==='error') errors.push(e.text().slice(0,90))});
  await page.context().setOffline(true);
  page.setDefaultTimeout(4000);
  await page.goto(pathToFileURL(output('index.html')).href);
  const sheet=page.locator('.overview');
  await sheet.waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await compare(output('compare.png'), await sheet.screenshot());
  for(let i=1;i<=5;i++){
    await page.locator('.choose').nth(i-1).click();
    await page.mouse.move(0,0);
    const box=page.locator(i===5 ? '.top-nav .top-actions' : '.top-nav .account-'+i);
    await box.waitFor();
    await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.querySelectorAll('image')].map(e=>{const im=new Image();im.src=e.href.baseVal;return im.decode()}))});
    assert.equal(await box.locator('.t-avatar').count(),0);
    assert.equal(await box.locator(i===5 ? '.user-name' : '.name').innerText(),'赵云');
    assert.equal(await box.getByText('管理员',{exact:true}).count(),1);
    assert.equal(await box.getByRole('button',{name:'消息通知'}).count(),1);
    assert.equal(await box.getByRole('button',{name:'退出登录'}).count(),1);
    for(const width of [1424,1184,1024]) {
      await page.setViewportSize({width,height:860});
      const b=await box.boundingBox(),id=await page.locator('.identity-context').boundingBox();
      console.log(i,width,Math.round(b.x),b.width,b.height);
      assert(b.x>=id.x+id.width && b.y>=0 && b.y+b.height<=64 && b.x+b.width<=width);
      if(width===1424) await compare(output('0'+i+'.png'), await page.screenshot({clip:{x:0,y:0,width,height:94},animations:'disabled'}));
      if (width===1424 && i===5) {
        await page.locator('.brand-context-select').click();
        const popup = page.locator('.zdm-identity-popup');
        await popup.locator('.t-select-option').first().waitFor();
        await popup.evaluate(el=>Promise.all(el.parentElement.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));
        assert.deepEqual(await popup.locator('.identity-glyph').evaluateAll(els=>els.map(el=>el.dataset.kind)),['chart-line-board','undertake-delivery','storefront']);
        await page.mouse.move(0,0);
        await compare(output('05-open.png'), await page.screenshot({clip:{x:0,y:0,width,height:344},animations:'disabled'}));
        await page.keyboard.press('Escape');
        await popup.waitFor({state:'hidden'});
      }
    }
    await page.locator('.brand-context-select').click();
    await page.locator('.zdm-identity-popup').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.zdm-identity-popup').waitFor({state:'hidden'});
    await page.locator('nav a').click();
    await sheet.waitFor();
  }
  await page.keyboard.press('4');
  await page.locator('.top-nav .account-4').waitFor();
  await page.locator('nav button').first().click();
  await page.locator('.top-nav .account-1').waitFor();
  assert.deepEqual(errors,[]);
  console.log(browser.version(),'offline OK');
}finally{await browser.close()}
