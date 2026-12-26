import { offlinePage, settle } from './render-context.mjs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const url = file => new URL('review/' + file, import.meta.url);
const file = name => fileURLToPath(url(name));
const live = (kind, view = 'list') => 'preview.html?plan=6&kind=' + kind + '&view=' + view;
const shot = (kind, view) => '06-' + kind + '-' + view + '.png';
const { browser, page } = await offlinePage();
const problems = new Set();
page.on('request', r => { if (/^https?:/.test(r.url())) problems.add(r.url()); });
page.on('pageerror', e => problems.add(e.message));
page.on('console', m => { if (m.type() === 'error') problems.add(m.text().slice(0,240)); });
const drawer = page.locator('.t-drawer--open');
const dialog = page.locator('.t-dialog:visible');
const links = drawer.locator('.pricing-records [data-detail]');
const keyword = drawer.locator('[data-query-search-scope] input, input[data-query-search-scope]').first();
const open = async (kind, view) => {
  await page.goto(url(live(kind,view)).href);
  await links.first().waitFor();
  if (view === 'detail') await dialog.locator('.comparison').waitFor();
  await settle(page);
  assert.doesNotMatch(await drawer.innerText(), /操作类型|变更价格项|批次|批量定价|配置联动|指导价|A级门店/);
  const identity = kind === 'slab' ? ['大板信息','大板编号 / 尺寸'] : ['商品信息','规格信息'];
  const headers = await drawer.locator('.pricing-records thead tr').first().locator('th').allInnerTexts();
  assert.deepEqual(headers.map(label => label.trim()), [...identity, '操作人', '操作时间', '操作']);
};
const checkDetail = async (n) => {
  const text = await dialog.innerText();
  assert.match(text, /2026-12-26 10:28(?!:)/);
  assert.doesNotMatch(text, /跟随配置|手工价格|\d\d:\d\d:\d\d/);
  assert.equal((text.match(/系数 \d+\.\d{2}/g) ?? []).length, n * 2);
  for (const [index, icon, label] of [[2,'跟','跟随配置'],[3,'手','手工价格']]) {
    const badges = dialog.locator('.comparison tbody td:nth-child(' + index + ') .price-source-badge');
    assert.deepEqual(await badges.allTextContents(), Array(n).fill(icon));
    assert.equal(await badges.and(dialog.locator('button:disabled[aria-label="' + label + '"]')).count(), n);
  }
};
const close = async () => {
  await dialog.locator('.t-dialog__footer button').last().click();
  await dialog.waitFor({state:'hidden'});
};
const search = async (value, count) => {
  await keyword.fill(value);
  await drawer.getByRole('button',{name:'查询'}).click();
  await settle(page);
  assert.equal(await links.count(),count,value);
};
try {
  for (const kind of ['finished','slab']) {
    const slab = kind === 'slab';
    await open(kind,'list');
    await page.screenshot({path:file(shot(kind,'list')), animations:'disabled'});
    await links.first().click();
    await dialog.locator('.comparison').waitFor();
    await settle(page);
    await checkDetail(slab ? 3 : 2);
    const body = await dialog.innerText();
    assert.doesNotMatch(body,/操作类型|批次|配置联动|批量定价|仅看变更|830161|830160/);
    assert.match(body,slab ? /YDJ-281-18/ : /830162/);
    assert.match(body,slab ? /8,040\.00/ : /5,400\.00/);
    assert.match(body,slab ? /8,576\.00/ : /5,760\.00/);
    assert.equal(await dialog.locator('.comparison tbody tr').count(),slab ? 3 : 2);
    await page.screenshot({path:file(shot(kind,'detail')), animations:'disabled'});
    await open(kind,'detail');
    const direct = await page.screenshot({animations:'disabled'});
    assert.ok(direct.equals(await readFile(file(shot(kind,'detail')))), kind+' 详情直达');
    console.log(kind,'列表、详情及直达图像一致');
  }
  const overview = await browser.newPage({viewport:{width:2160,height:1000},offline:true,locale:'zh-CN'});
  await overview.goto(url('06.html').href);
  await settle(overview);
  assert.equal(await overview.locator('figure img').count(),4);
  for (const kind of ['finished','slab']) for (const view of ['list','detail']) {
    const figure = overview.locator('figure').filter({has:overview.locator('img[src="'+shot(kind,view)+'"]')});
    assert.equal(await figure.locator('figcaption a').getAttribute('href'),live(kind,view));
    assert.equal(await figure.locator('img').evaluate(i=>i.naturalWidth),3360);
  }
  assert.equal(await overview.locator('header a').getAttribute('href'),live('accessory'));
  await overview.screenshot({path:file('06-overview.png'),fullPage:true, animations:'disabled'});
  await overview.close();
  await page.setViewportSize({width:1366,height:768});
  for (const [kind,product,ref] of [
    ['finished','190047','830161'], ['accessory','291274','830161'], ['slab','106218','ydj-281-18'],
  ]) {
    const slab = kind === 'slab';
    await open(kind,'list');
    assert.match(await keyword.getAttribute('placeholder'), slab ? /商品ID.*大板编号/ : /商品ID.*规格ID/);
    await drawer.locator('.zdm-admin-pagination').getByText('2',{exact:true}).click();
    await search(product,slab ? 1 : 3);
    const rows = drawer.locator('.pricing-records tbody tr');
    for (const [i, id] of (slab ? ['YDJ-281-18'] : ['830162','830161','830160']).entries()) {
      const row = await rows.nth(i).innerText();
      assert.ok(row.includes(product) && row.includes(id));
      assert.equal(await rows.nth(i).locator('td').nth(3).innerText(),'2026-12-26 10:28');
    }
    await search(ref,1);
    await links.first().click();
    await dialog.locator('.comparison').waitFor();
    await settle(page);
    const body = await dialog.innerText();
    assert.ok(body.includes(ref.toUpperCase()) && body.includes(product));
    await checkDetail(slab ? 3 : 2);
    for (const [state,label] of [['auto','跟随配置'],['manual','手工价格']]) {
      await dialog.locator('.price-source-badge.is-' + state).first().hover();
      await page.getByText(label,{exact:true}).first().waitFor({state:'visible'});
    }
    await page.mouse.move(2,2);
    if (!slab) {
      assert.doesNotMatch(body,/830162|830160|指导价/);
      assert.match(body,/A级门店/);
      assert.match(body,/B级门店/);
    }
    const box = await dialog.boundingBox();
    assert.ok(box.y>=0 && box.y+box.height<=768);
    await close();
    assert.equal(await keyword.inputValue(),ref);
    assert.equal(await links.count(),1);
    await keyword.fill('无匹配样例');
    await keyword.press('Enter');
    await drawer.getByText('暂无符合条件的操作日志').waitFor();
    await drawer.getByRole('button',{name:'重置'}).click();
    assert.equal(await links.count(),10);
    console.log(kind,'分钟时间、只读图标及提示、查询、详情、翻页、空结果和重置通过');
  }
  assert.deepEqual([...problems],[]);
} finally {
  await browser.close();
}
