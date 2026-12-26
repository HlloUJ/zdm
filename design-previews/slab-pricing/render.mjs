import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const review = name => new URL('review/' + name, import.meta.url);
const viewport = { width: 1745, height: 860 };
const browser = await chromium.launch({ headless: true });
try {
  const errors = new Set();
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: 'zh-CN', reducedMotion: 'reduce' });
  page.setDefaultTimeout(6500);
  page.on('pageerror', e => errors.add(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.add(m.text().slice(0, 180)); });
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.add(r.url().slice(0, 120)); });
  await page.context().setOffline(true);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async id => { window.copiedId = id; } } });
  });
  const settle = () => page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, img => img.decode()));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    await Promise.all(document.getAnimations().filter(x => x instanceof CSSTransition).map(a => a.finished.catch(() => {})));
  });
  const shot = async name => {
    await settle();
    await page.screenshot({ path: fileURLToPath(review(name + '.png')), animations: 'disabled' });
  };
  const board = page.locator('.sheet-board');
  const grid = board.locator('.grid-box .t-table__content');
  const toolbar = board.locator('.zdm-admin-list-layout__toolbar');
  const search = board.locator('.sheet-search input');
  const filters = board.locator('.t-radio-button');
  const ids = () => board.locator('[data-product]').evaluateAll(list => list.map(el => el.dataset.product));
  const rows = board.locator('[data-slab]');
  const field = (r, c) => board.locator('[data-row="' + r + '"][data-field="' + c + '"]');
  const source = (r, c) => field(r, c).locator('..').locator('.price-source-badge');
  const toggle = board.locator('.toggle-screen');
  const drawer = page.locator('.t-drawer--open');
  const detail = drawer.locator('.sheet-product');
  const modal = page.locator('.t-dialog:visible');
  const open = async id => {
    await board.locator('[aria-label="查看商品详情 ' + id + '"]').click();
    await detail.waitFor();
    await page.mouse.move(0, 0);
    await settle();
    assert.equal((await drawer.locator('.t-drawer__content-wrapper').boundingBox()).width, Math.min(872, page.viewportSize().width));
    assert.match(await detail.innerText(), new RegExp('商品ID ' + id));
    assert.doesNotMatch(await detail.innerText(), /规格|库存|指导价|成本价|门店拿货价|商品属性|未填写/);
    assert.ok(await drawer.locator('.t-drawer__body').evaluate(el => el.scrollWidth <= el.clientWidth));
  };
  const close = async () => {
    await page.keyboard.press('Escape');
    await detail.waitFor({ state: 'detached' });
    await settle();
  };
  const start = async () => {
    await page.goto(review('index.html').href);
    await field(0, 0).waitFor();
    await page.mouse.move(0, 0);
    await settle();
  };
  const zoom = async (button, label) => {
    await button.click();
    await modal.waitFor();
    await settle();
    assert.equal(await modal.locator('img').getAttribute('alt'), label);
    assert.ok(await modal.locator('img').evaluate(img => img.naturalWidth > 300 && img.getBoundingClientRect().bottom <= innerHeight));
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
    await settle();
  };
  const highlight = async (r, c) => {
    await settle();
    assert.ok(await field(r, c).evaluate(el => {
      const cell = el.closest('td');
      const grid = cell.closest('.grid-box');
      const gray = td => getComputedStyle(td).backgroundColor === 'rgb(243, 243, 243)';
      return Array.from(cell.parentElement.cells).every(gray)
        && Array.from(grid.querySelectorAll('tr')).every(tr => gray(tr.cells[cell.cellIndex]))
        && grid.querySelectorAll('tr[data-active-row]').length === 1;
    }), '高亮应覆盖当前行、列和表头');
  };

  console.log('Chromium', browser.version(), viewport);
  await start();
  assert.equal(await board.getAttribute('data-look'), '07');
  assert.deepEqual(await filters.allInnerTexts(), ['全部大板 200', '缺价大板 24']);
  assert.equal(await rows.count(), 10);
  assert.doesNotMatch(await board.innerText(), /规格|SKU/);
  assert.ok(await page.locator('.t-menu__item.t-is-active[data-menu-path="/supply-chain/slab-pricing"]').filter({ hasText: '大板定价' }).count() === 1);
  assert.equal(await board.locator('.cost-line [contenteditable]').count(), 0);
  assert.equal(await search.getAttribute('placeholder'), '请输入大板名称/ID/大板编号');
  assert.equal(await board.locator('[data-query-search-scope="大板名称/ID/大板编号"]').count(), 1);
  await shot('pricing');
  await open('106218');
  await shot('detail');
  assert.ok(await detail.locator('.detail-ids').evaluate(el => Math.abs(el.children[0].getBoundingClientRect().top - el.children[1].getBoundingClientRect().top) < 2));
  assert.equal(await detail.locator('.size-pairs strong').count(), 4);
  assert.deepEqual(await detail.locator('[data-group]').evaluateAll(groups => groups.map(el => el.querySelectorAll('.field-value').length)), [8, 2]);
  assert.match(await detail.innerText(), /YDJ-281-18/);
  assert.match(await detail.locator('[data-group="sales"]').innerText(), /荒料编号\s*HL-26-281/);
  assert.match(await detail.innerText(), /5\.38 ㎡/);
  await zoom(detail.getByRole('button', { name: '查看1:1主图' }), '1:1主图');
  await zoom(detail.getByRole('button', { name: '查看扫描图' }), '扫描图');
  await zoom(detail.getByRole('button', { name: '查看设计图' }), '设计图');
  await detail.getByRole('button', { name: '复制商品 ID 106218' }).click();
  assert.equal(await page.evaluate(() => window.copiedId), '106218');
  await close();
  await zoom(board.locator('.thumb').first(), '1:1主图');
  await start();
  await field(1, 2).hover();
  await highlight(1, 2);
  await field(1, 2).click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await highlight(2, 3);
  await page.mouse.move(0, 0);
  await highlight(2, 3);
  await toggle.click();
  await settle();
  await field(3, 5).hover();
  await highlight(3, 5);
  await shot('fullscreen');
  await page.keyboard.press('Escape');
  await page.locator('.sheet-board:not(.expanded)').waitFor();
  console.log('定价表、详情、主图和扫描图、设计图、复制、普通及全屏行列高亮通过');
  // Cross-page editing, missing price membership, and changes to price sources.
  const edit = async (r, c, value) => {
    await field(r, c).click();
    if (value) await page.keyboard.type(value);
    else await page.keyboard.press('Backspace');
    await page.keyboard.press('Tab');
  };
  const flip = async (r, c, cancel = false) => {
    await source(r, c).click();
    await page.getByRole('button', { name: cancel ? '取消' : '确认更改价格浮动方式', exact: true }).click();
    await modal.waitFor({ state: 'hidden' });
  };
  const save = toolbar.getByRole('button', { name: '保存', exact: true });
  const unsaved = board.locator('.unsaved');
  const pager = board.locator('.zdm-admin-pagination');
  const current = pager.locator('.t-pagination__number.t-is-current');
  const position = () => grid.evaluate(el => [el.scrollLeft, el.scrollTop]);
  const size = async n => {
    await pager.locator('.t-select').click();
    const options = page.locator('.t-select-option:visible');
    await options.nth(2).waitFor();
    assert.deepEqual(await options.allInnerTexts(), ['10 条/页', '20 条/页', '50 条/页']);
    await options.filter({ hasText: n + ' 条/页' }).click();
    await options.first().waitFor({ state: 'hidden' });
    await settle();
    assert.equal(await rows.count(), n);
  };

  await start();
  assert.ok(await detail.count() === 0);
  await grid.evaluate(el => el.scrollTo(el.scrollWidth, el.scrollHeight));
  await settle();
  const original = await position();
  assert.ok(original.every(x => x > 0));
  await open('106209');
  assert.equal(await detail.locator('.product-photo').first().getAttribute('aria-label'), '查看扫描图');
  assert.equal(await detail.getByRole('button', { name: '查看扫描图' }).count(), 1);
  await close();
  assert.deepEqual(await position(), original);
  for (const [text, count] of [['意大利绿', 25], ['HL-26-281', 0], ['YDJ-281-18', 1], ['106218', 1], ['不存在的大板', 0]]) {
    await search.fill(text);
    await settle();
    assert.equal(await filters.first().innerText(), '全部大板 ' + count);
    if (!count) assert.match(await board.innerText(), /没有符合条件的大板/);
    if (count === 1) assert.deepEqual(await ids(), ['106218']);
  }
  await search.fill('');
  await filters.last().click();
  assert.deepEqual((await ids()).slice(0, 3), ['106218', '106215', '106213']);
  assert.ok(!(await ids()).includes('106209'), '只缺指导价不计入缺价大板');
  assert.equal(await field(1, 2).innerText(), '');
  assert.equal(await field(1, 6).innerText(), '');
  await edit(1, 2, '2730');
  assert.equal(await field(1, 1).innerText(), '1.40');
  await edit(0, 3, '1.55');
  await page.keyboard.press('Tab');
  assert.equal(await field(0, 4).innerText(), '4,154.00');
  assert.equal(await source(0, 3).innerText(), '手');
  assert.equal(await filters.last().innerText(), '缺价大板 24');
  assert.equal(await unsaved.innerText(), '2 片大板未保存');
  await search.fill('YDJ-281-18');
  await toggle.click();
  await open('106218');
  await close();
  assert.ok(await page.locator('.sheet-board.expanded').isVisible());
  assert.equal(await field(0, 4).innerText(), '4,154.00');
  assert.deepEqual(await ids(), ['106218']);
  assert.equal(await search.inputValue(), 'YDJ-281-18');
  await page.keyboard.press('Escape');
  await search.fill('');
  await settle();
  await page.mouse.move(0, 0);
  await search.blur();
  await shot('partial');
  await save.click();
  await page.getByText('已在预览中保存 2 片大板的修改').waitFor();
  assert.equal(await filters.last().innerText(), '缺价大板 23');
  assert.equal((await ids())[0], '106215');
  assert.equal(await field(0, 2).innerText(), '2,730.00');
  assert.equal(await field(0, 6).innerText(), '');
  assert.equal(await field(0, 4).innerText(), '2,925.00');
  assert.equal(await unsaved.innerText(), '');
  await filters.first().click();
  assert.equal(await field(0, 4).innerText(), '4,154.00');
  await flip(0, 3, true);
  assert.equal(await source(0, 3).innerText(), '手');
  assert.equal(await field(0, 4).innerText(), '4,154.00');
  await flip(0, 3);
  assert.equal(await field(0, 4).innerText(), '4,020.00');
  assert.equal(await source(0, 3).innerText(), '跟');
  await flip(0, 3);
  assert.equal(await field(0, 4).innerText(), '4,020.00');
  assert.equal(await source(0, 3).innerText(), '手');
  await edit(0, 0, '7000');
  assert.equal(await field(0, 0).innerText(), '7,000.00');
  assert.equal(await source(0, 0).innerText(), '手');
  await flip(0, 0);
  assert.equal(await field(0, 0).innerText(), '8,040.00');
  assert.equal(await field(0, 4).innerText(), '4,020.00');
  await edit(0, 0, '');
  await save.click();
  assert.equal(await filters.last().innerText(), '缺价大板 23');
  assert.equal(await field(0, 0).innerText(), '');
  console.log('扫描图回退、滚动恢复、3 种搜索及排除荒料编号、缺价筛选、跨筛选草稿、部分保存、系数双向计算、指导价独立与价格来源通过');

  await start();
  await field(9, 1).click();
  await page.keyboard.press('Enter');
  await field(10, 1).waitFor();
  await highlight(10, 1);
  assert.equal(await current.innerText(), '2');
  await page.keyboard.press('Shift+Enter');
  await field(9, 1).waitFor();
  await highlight(9, 1);
  assert.equal(await current.innerText(), '1');
  await pager.getByText('2', { exact: true }).click();
  await size(20);
  assert.equal(await current.innerText(), '2');
  assert.equal((await ids())[0], '106198');
  await size(50);
  assert.equal(await current.innerText(), '2');
  const seen = [];
  for (let pageNo = 1; pageNo <= 4; pageNo++) {
    await pager.getByText(String(pageNo), { exact: true }).click();
    await settle();
    seen.push(...await ids());
  }
  assert.deepEqual(seen, Array.from({ length: 200 }, (_, i) => String(106218 - i)));
  await toggle.click();
  await settle();
  await board.evaluate(el => el.scrollTop = el.scrollHeight);
  await grid.evaluate(el => el.scrollLeft = el.scrollWidth);
  await settle();
  await field(199, 20).hover();
  await highlight(199, 20);
  assert.ok(await board.evaluate(el => {
    const bar = el.querySelector('.zdm-admin-list-layout__toolbar').getBoundingClientRect();
    const header = el.querySelector('.t-table__affixed-header-elm');
    const body = el.querySelector('.t-table__content');
    const cells = body.querySelector('tbody tr').cells;
    return bar.top === 0 && Math.abs(bar.bottom - header.getBoundingClientRect().top) < 1
      && body.scrollLeft > 0 && body.scrollLeft === header.scrollLeft
      && Array.from(header.querySelectorAll('th')).every((th, i) =>
        Math.abs(th.getBoundingClientRect().left - cells[i].getBoundingClientRect().left) < 1);
  }), '全屏横向滚动至末列时列标题与内容应对齐');
  await page.keyboard.press('Escape');
  await start();
  for (const width of [1440, 1280, 1120]) {
    await page.setViewportSize({ width, height: 800 });
    await settle();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth
      && document.querySelector('.zdm-admin-pagination').getBoundingClientRect().bottom <= innerHeight));
    await open('106217');
    assert.equal(await detail.locator('[data-group="basic"] .field-value').count(), 6);
    assert.doesNotMatch(await detail.innerText(), /扣角/);
    await close();
  }
  console.log('跨页键盘、200 条独立大板顺序、10/20/50 分页、全屏固定表头、窄屏与可选字段通过');
  assert.deepEqual([...errors], []);
} finally {
  await browser.close();
}
