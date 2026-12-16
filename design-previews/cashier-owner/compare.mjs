import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const review = new URL('./review/', import.meta.url);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({viewport:{width:1224,height:1060},offline:true,locale:'zh-CN'});
  await page.goto(new URL('index.html', review).href);
  for (let i=1;i<=(process.argv.includes('--01') ? 1 : 5);i++) {
    await page.locator('nav a').nth(i-1).click();
    await page.waitForFunction(i=>document.querySelector('#try').href.endsWith('plan='+i),i);
    await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())));
    await page.locator('section').screenshot({path:fileURLToPath(new URL('0'+i+'-states.png',review))});
    await page.locator('#try').click();
    await page.locator('.owner-trigger').waitFor({timeout:3000});
    assert.equal(await page.locator('.cashier').getAttribute('data-owner-plan'), String(i));
    await page.goBack();
  }
} finally { await browser.close(); }
