import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const here = fileURLToPath(new URL('.', import.meta.url));
const output = name => resolve(here,'review',name);
async function compare(file, bytes) {
  assert(bytes.equals(await readFile(file)), file + ' 与定稿不一致');
}
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1184,height:860},deviceScaleFactor:2,locale:'zh-CN',reducedMotion:'reduce'});
  const issues = [];
  page.on('request',r=>{ if(/^https?:/.test(r.url())) issues.push(r.url()) });
  page.on('pageerror',e=>issues.push(e.message));
  page.on('console',e=>{if(e.type()==='error') issues.push(e.text().slice(0,120))});
  await page.context().setOffline(true);
  page.setDefaultTimeout(5000);
  await page.goto(pathToFileURL(output('index.html')).href);
  const ready = async () => page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('image')].map(el=>{
      const img = new Image(); img.src = el.href.baseVal; return img.decode();
    }));
    await new Promise(resolve => requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
  const names = ['运营管理平台','供应链协同系统','赵云的01号门店'];
  const types = ['运营端','供应链端','门店端 · 合伙人门店'];
  const trigger = page.locator('.brand-context-select');
  for (let i=1;i<=5;i++) {
    if (i!==1) await page.keyboard.press(String(i));
    const popup = page.locator(i===4 ? '.zdm-identity-popup:visible' : '.switch-'+i+':visible');
    const options = popup.locator('.t-select-option');
    await popup.waitFor();
    await page.mouse.move(0,0);
    await ready();
    await popup.locator('.t-select-option').first().waitFor();
    await popup.evaluate(el=>Promise.all(el.parentElement.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));
    assert.deepEqual(await options.locator('.identity-name').allInnerTexts(),names);
    assert.deepEqual(await options.locator('.identity-type').allInnerTexts(),types);
    const box = await popup.boundingBox();
    console.log('0'+i, box);
    assert(box.x>=0 && box.x+box.width<=600 && box.y+box.height<=388);
    assert.equal((await page.locator('.top-nav').boundingBox()).height,64);
    for (const n of [0,1,2]) {
      await popup.waitFor();
      const current = popup.locator('.t-select-option.t-is-selected');
      await current.getByText(names[n],{exact:true}).waitFor({state:'visible'});
      assert.equal(await current.locator('.identity-name').innerText(),names[n]);
      assert.equal(await trigger.locator('.identity-name').innerText(),names[n]);
      assert.equal(await trigger.locator('.identity-type').innerText(),types[n]);
      if (i===2 || i===4) {
        const kinds = ['chart-line-board','undertake-delivery','storefront'];
        assert.deepEqual(await options.locator('.identity-glyph').evaluateAll(els=>els.map(el=>el.dataset.kind)),kinds);
        assert.equal(await trigger.locator('.identity-glyph').getAttribute('data-kind'),kinds[n]);
        assert.equal(await current.locator('.identity-glyph').getAttribute('data-kind'),kinds[n]);
        assert.equal(await options.locator('.identity-glyph path').count() >= 3,true);
      }
      assert.equal(await current.locator('.identity-current-check').count(),1);
      assert(await current.locator('.identity-current-check').evaluate(el=>{
        const s=getComputedStyle(el); return s.color!==s.backgroundColor;
      }));
      assert(await popup.evaluate(el=>[...el.querySelectorAll('.identity-name,.identity-type,.t-select__list')].every(e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1)));
      if(n===0) await compare(output([2,4].includes(i) ? '0'+i+'-v2.png' : '0'+i+'.png'), await page.screenshot({clip:{x:0,y:0,width:600,height:388},animations:'disabled'}));
      if(i===4 && n>0) {
        await page.mouse.move(0,0);
        await ready();
        await popup.evaluate(el=>Promise.all(el.parentElement.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));
        await compare(output(n===1 ? '04-supply.png':'04-store.png'), await page.screenshot({clip:{x:0,y:0,width:600,height:388},animations:'disabled'}));
      }
      await options.nth((n+1)%3).click();
      await popup.waitFor({state:'hidden'});
      await trigger.click();
      await popup.waitFor();
    }
    await page.keyboard.press('Escape');
    await popup.waitFor({state:'hidden'});
  }
  await page.goto(pathToFileURL(output('index.html')).href+'?panel#1');
  for (let i=1;i<=5;i++) {
    if (i!==1) await page.keyboard.press(String(i));
    const popup = page.locator(i===4 ? '.zdm-identity-popup:visible' : '.switch-'+i+':visible');
    await popup.locator('.t-select-option').first().waitFor();
    await ready();
    await popup.evaluate(el=>Promise.all(el.parentElement.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));
    const {x,y,width,height} = await popup.boundingBox();
    const clip = { x:Math.round(x + width/2 - 204), y:Math.round(y + height/2 - 164), width:408, height:328 };
    await compare(output([2,4].includes(i) ? 'panel-0'+i+'-v2.png' : 'panel-0'+i+'.png'), await page.screenshot({clip,animations:'disabled'}));
  }
  await page.setViewportSize({width:1304,height:824});
  await page.goto(pathToFileURL(output('compare.html')).href);
  await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())));
  await compare(output('compare-04.png'), await page.screenshot({fullPage:true}));
  await page.locator('main a').nth(4).click();
  await page.locator('.switch-5').waitFor();
  await page.locator('nav button').nth(1).click();
  await page.locator('.switch-2').waitFor();
  assert.deepEqual(issues,[]);
  console.log(browser.version(),'offline OK');
} finally { await browser.close(); }
