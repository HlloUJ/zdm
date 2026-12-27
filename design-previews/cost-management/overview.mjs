import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { openPreview, ids, settle } from './preview-tools.mjs';

await openPreview(async page => {
  await page.setViewportSize({ width: 1800, height: 966 });
  await page.goto(new URL('./review/compare.html',import.meta.url).href);
  const select = page.locator('#kind');
  for (const kind of ids) {
    await select.selectOption(kind);
    await settle(page);
    const cards = page.locator('article');
    assert.equal(await cards.count(),5);
    for (let i=0;i<5;i++) {
      const row = cards.nth(i);
      assert.equal(await row.locator('img').evaluate(e => e.naturalWidth),1560);
      assert.equal(await row.locator('.view').getAttribute('href'),'0'+(i+1)+'-'+kind+'.png');
      assert.equal(await row.locator('h2 a').getAttribute('href'),'index.html?plan='+(i+1)+'&kind='+kind);
    }
    if(kind==='finished') await page.screenshot({
      path:fileURLToPath(new URL('./review/overview.png',import.meta.url)), fullPage:true
    });
  }
  const tabPromise = page.waitForEvent('popup');
  await page.locator('h2 a').nth(1).click();
  const tab = await tabPromise;
  await tab.waitForSelector('[data-plan="2"] [data-cost-key^="slab-"]');
  await tab.close();
  console.log('三类商品的对照图、15 个原图与试填链接、独立打开大板 02 通过');
});
