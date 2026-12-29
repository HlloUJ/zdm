import { offlinePage, settle } from './render-context.mjs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const {browser,page} = await offlinePage(1);
try {
  await page.setViewportSize({width:2160,height:1000});
  for(const plan of [1,2,3,4,5]){
    await page.goto(new URL('review/overview.html?plan='+plan,import.meta.url).href);
    await settle(page);
    assert.equal(await page.locator('figure img').count(),4);
    assert.equal(await page.locator('[aria-current]').getAttribute('href'),'?plan='+plan);
    const output = new URL('review/0'+plan+'-overview.png',import.meta.url);
    await page.screenshot({path:fileURLToPath(output),animations:'disabled',fullPage:true});
  }
}finally{await browser.close();}
