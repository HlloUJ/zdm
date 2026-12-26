import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { offlinePage, settle } from './render-context.mjs';

const review = name => new URL('review/' + name, import.meta.url);
const {browser,page} = await offlinePage();
const failures = new Set();
page.on('pageerror',e=>{ failures.add(e.message); console.error(e.message.slice(0,300)); });
page.on('console', m=>{ if (m.type()==='error') { failures.add(m.text()); console.error(m.text().slice(0,300)); } });
page.on('request', request=>{ if (/^https?:/.test(request.url())) failures.add(request.url()); });
const drawer = page.locator('.t-drawer--open');
const dialog = page.locator('.t-dialog:visible');
const links = page.locator('.pricing-records [data-detail]');
const mock = (plan,kind,view='list') => review('preview.html?plan='+plan+'&kind='+kind+'&view='+view).href;
async function capture(name) {
  await settle(page);
  assert.deepEqual([...failures],[]);
  await page.screenshot({path:fileURLToPath(review(name+'.png')),animations:'disabled'});
}
async function checkList(plan,kind) {
  await page.goto(mock(plan,kind));
  await drawer.waitFor();
  await links.first().waitFor();
  assert.equal(await links.count(),10);
  const logTitle = await drawer.textContent();
  assert.ok(logTitle.includes(kind==='slab'?'大板定价操作日志':'成品现货定价操作日志'));
  assert.ok(logTitle.includes(kind==='slab'?'YDJ-281-18':'洞石长餐桌'));
}
try {
  const plans = process.argv.slice(2).map(Number);
  for (const plan of plans.length ? plans : [1,2,3,4,5]) {
    for (const kind of ['finished','slab']) {
      const path = '0'+plan+'-'+kind;
      await checkList(plan,kind);
      await capture(path+'-list');
      const last = await links.last().boundingBox();
      await links.first().click();
      await dialog.locator('.comparison').waitFor();
      await capture(path+'-detail');
      const dimensions = await dialog.evaluate(el=>({
        size:[el.offsetWidth,el.offsetHeight], spill:[...el.querySelectorAll('.t-table__content')].map(node=>node.scrollWidth-node.clientWidth),
        clipped:el.getBoundingClientRect().bottom>innerHeight,
      }));
      console.log(path, 'last row',Math.round(last.y),JSON.stringify(dimensions));
      assert.ok(!dimensions.clipped);
      assert.ok((await dialog.innerText()).includes(kind==='slab'?'鱼肚金大板':'洞石长餐桌'));
      assert.ok(await dialog.locator('.amount-set.changed').count()>0);
      await dialog.getByRole('button',{name:'全屏显示'}).click();
      await page.locator('.sales-fullscreen-panel.is-fullscreen').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.sales-fullscreen-panel.is-fullscreen').waitFor({state:'hidden'});
      assert.equal(await dialog.count(),1);
      await dialog.locator('.t-dialog__footer button').last().click();
      await dialog.waitFor({state:'hidden'});
      assert.ok(await drawer.isVisible());
    }
  }
  assert.deepEqual([...failures],[]);
} finally { await browser.close(); }
