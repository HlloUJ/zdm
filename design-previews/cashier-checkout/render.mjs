import { chromium } from 'playwright';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const review=new URL('./review/',import.meta.url);
const plans=process.argv.includes('--06')?[6]:[1,2,3,4,5,6];
const browser=await chromium.launch();
const errors=[];
try{
  console.log('Chromium',browser.version());
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,locale:'zh-CN',offline:true});
  page.setDefaultTimeout(3000);
  page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  const wait=async()=>{await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(400)};
  for(const i of plans){
    await page.goto(new URL('preview.html?plan='+i,review).href);
    await wait();
    await page.locator('.contact:visible').waitFor();
    await page.screenshot({path:fileURLToPath(new URL('0'+i+'.png',review)),animations:'disabled'});
    console.log(i,await page.locator('.contact:visible,.goods:visible,.confirm:visible,.cashier__body:visible').evaluateAll(ns=>ns.map(el=>[el.className.split(' ')[0],...['x','y','width','height'].map(k=>Math.round(el.getBoundingClientRect()[k])),el.scrollHeight-el.clientHeight])));
  }
  await page.goto(new URL('index.html',review).href);
  await page.reload();
  for(const i of plans){
    await page.locator('nav a').nth(i-1).click();
    await page.waitForFunction(n=>document.querySelector('img').src.endsWith('0'+n+'.png')&&document.querySelector('img').naturalWidth===1440,i);
    await page.locator('#try').click();
    await wait();
    if(i===6){
      assert.equal(await page.locator('.paste-box').count(),0);
      assert.equal(await page.locator('.synced:visible').count(),1);
      assert.equal(await page.locator('.goods .line').count(),3);
      assert.match(await page.locator('.checkout-foot').innerText(),/12,800.00/);
      for(const [width,height] of [[1366,768],[1440,900]]){
        await page.setViewportSize({width,height});
        await wait();
        const box=await page.locator('.confirm:visible').boundingBox();
        assert.ok(box.y+box.height<=height && box.x+box.width<=width);
        assert.ok(await page.locator('.fields').evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('.checkout-foot').getBoundingClientRect().top));
      }
      await page.locator('.paste').click();
      await page.locator('.recognize').click();
      await page.locator('.paste-box').waitFor({state:'hidden'});
      assert.match(await page.locator('.fields input').last().inputValue(),/1201/);
    }
    if(i===2) await page.locator('.recognize').click();
    if(i===3){
      await page.locator('.place').nth(1).click();
      assert.equal(await page.locator('.place.chosen').count(),1);
      await page.locator('.place.chosen .t-link').click();
      assert.equal(await page.locator('.receiver input').first().inputValue(),'李文静');
    }
    const same=page.locator('.same');
    if(i===3||i===5)await same.click();
    await page.locator('.synced').waitFor();
    await same.click();
    await page.locator('.receiver').waitFor();
    await same.click();
    await page.locator('.history').click();
    await page.locator('.place').first().click();
    await page.locator('.confirm:visible').click();
    await page.locator('.success:visible').waitFor();
    await page.locator('.success button').click();
    await wait();
    await page.locator('.cashier-order-actions__submit:visible').click();
    await page.locator('.contact:visible').waitFor();
    console.log('预览导航、收货人切换、历史地址、模拟下单及返回通过',i);
    await page.goto(new URL('index.html#0'+i,review).href);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
