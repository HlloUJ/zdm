import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const file = path => fileURLToPath(new URL('review/' + path, import.meta.url));
const source = new URL('review/06.html', import.meta.url).href;
const browser = await chromium.launch({ headless: true });
const errors = new Set();
try {
  const viewport = { width: 1745, height: 860 };
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: 'zh-CN', reducedMotion: 'reduce' });
  page.setDefaultTimeout(4500);
  page.on('pageerror', e => errors.add(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.add(m.text().slice(0, 220)); });
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.add(r.url().slice(0, 100)); });
  await page.context().setOffline(true);
  // Record even unsuccessful attempts to switch the operating system's fullscreen mode.
  await page.addInitScript(() => {
    window.nativeFullscreenCalls = 0;
    for (const [target, key] of [[Element.prototype, 'requestFullscreen'], [Document.prototype, 'exitFullscreen']]) {
      target[key] = async () => { window.nativeFullscreenCalls++; };
    }
  });
  await mkdir(file('checks'), { recursive: true });
  async function settle() {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('img, image')].map(el => {
        const img = new Image();
        img.src = el.src || el.href.baseVal;
        return img.decode();
      }));
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
  }
  const field = (r, c) => page.locator('[data-row="' + r + '"][data-field="' + c + '"]');
  const all = page.locator('[data-spec]');
  const filters = page.locator('.sheet-board .t-radio-button');
  const search = page.locator('.sheet-search input');
  const save = page.getByRole('button', { name: '保存', exact: true });
  const toggle = page.locator('.toggle-screen');
  const pagination = page.locator('.zdm-admin-pagination');
  const choosePage = n => pagination.getByText(String(n), { exact: true });
  const sheetScroll = page.locator('.grid-box .t-table__content');
  const detailView = page.locator('.t-drawer__body .product-detail').first();
  const active = (r, c) => field(r, c).evaluate(el => document.activeElement === el);
  const ids = () => all.evaluateAll(nodes => nodes.map(node => node.dataset.spec));
  const values = async (r, c) => (await field(r, c).innerText()).trim().replace(/,/g, '');
  async function snapshot(name) {
    await settle();
    await page.screenshot({ path: file(name + '.png'), animations: 'disabled' });
    const stats = await page.evaluate(() => {
      const box = sel => document.querySelector(sel).getBoundingClientRect();
      const first = box('[data-field="1"]');
      const td = document.querySelector('[data-field="1"]').closest('td').getBoundingClientRect();
      const rate = document.querySelector('[data-field="1"]');
      const amount = document.querySelector('[data-field="2"]');
      const link = document.querySelector('.grid-box .t-link');
      const action = link.closest('td').getBoundingClientRect();
      const spacing = [link.getBoundingClientRect().left - action.left, action.right - link.getBoundingClientRect().right];
      const font = sel => getComputedStyle(document.querySelector(sel));
      const texts = document.querySelectorAll('.grid-box th, .grid-box .identity > *, .number, .sheet-value, .grid-box .t-link');
      const sheet = box('.sheet-board');
      const layout = box('.sheet-layout');
      const scroller = document.querySelector('.grid-box .t-table__content');
      return {
        pageBounds: [layout.left, layout.right],
        scrollRange: scroller.scrollWidth - scroller.clientWidth,
        native: window.nativeFullscreenCalls || !!document.fullscreenElement,
        expanded: !!document.querySelector('.sheet-board.expanded'),
        fillsPage: sheet.top === 0 && sheet.left === 0 && sheet.width === innerWidth && sheet.height === innerHeight,
        sizes: [...new Set([...texts].map(el => getComputedStyle(el).fontSize))],
        weights: [font('[data-product] > :first-child').fontWeight, font('[data-spec] > :first-child').fontWeight],
        spacing: spacing.map(Math.round),
        pair: rate.closest('td') === amount.closest('td') && rate.closest('td').querySelectorAll('.sheet-value').length === 2,
        widths: [first.width, amount.getBoundingClientRect().width],
        gap: amount.getBoundingClientRect().left - first.right,
        scrollbar: font('.grid-box .t-table__content').scrollbarWidth,
        paging: box('.zdm-admin-pagination').bottom <= innerHeight,
        width: innerWidth, overflow: document.documentElement.scrollWidth - innerWidth,
        cell: [Math.round(first.width), Math.round(first.height)], td: [Math.round(td.width), Math.round(td.height)],
        last: Math.round(box('.grid-box .t-link').right), blank: document.querySelectorAll('.sheet-value.blank').length,
      };
    });
    console.log(name, JSON.stringify(stats));
    assert.equal(stats.native, false);
    assert.equal(stats.expanded, stats.fillsPage);
    assert.deepEqual(stats.pageBounds, stats.expanded ? [0, stats.width] : [256, stats.width - 24]);
    if (stats.width === viewport.width && stats.expanded) assert.equal(stats.scrollRange, 0);
    assert.deepEqual(stats.sizes, ['12px']);
    assert.deepEqual(stats.weights, ['400', '600']);
    assert.ok(stats.spacing.every(n => Math.abs(n - 16) <= 1));
    assert.ok(stats.pair && stats.gap > 0 && stats.gap <= 8);
    assert.deepEqual(stats.widths, [61, 92]);
    assert.equal(stats.scrollbar, 'none');
    assert.ok(stats.paging);
    assert.ok(stats.overflow <= 0 && stats.last <= stats.width && stats.cell[0] > 40 && stats.cell[1] > 32);
  }
  async function open() {
    await page.goto(source);
    await field(0, 0).waitFor();
    await settle();
  }
  console.log('Chromium', browser.version());
  await open();
  await snapshot('06');
  assert.equal(await page.locator('.sheet-info').count(), 0);
  const headers = page.locator('.grid-box thead th');
  assert.equal(await page.locator('.grid-box thead tr').count(), 1);
  assert.deepEqual((await headers.allTextContents()).map(s => s.trim()), [
    '缩略图','商品名称 / 商品ID','规格 / 规格ID','成本/指导价','A级门店','B级门店','C级门店','D级门店','E级门店','F级门店','操作',
  ]);
  const guideSource = page.locator('.number .price-source-badge').first();
  const firstCost = page.locator('.cost-value').first();
  assert.equal(await firstCost.innerText(), '1,600.00');
  assert.equal(await values(0, 0), '4800.00');
  assert.equal(await guideSource.innerText(), '跟');
  assert.equal(await page.locator('.cost-line [contenteditable], .cost-line input').count(), 0);
  assert.equal(await page.locator('.number .guide-value[contenteditable]').count(), 10);
  assert.ok(await field(5, 0).evaluate(el => getComputedStyle(el, '::before').content.includes('指导价') &&
    getComputedStyle(el.closest('td')).outlineStyle === 'solid' && getComputedStyle(el).outlineStyle === 'none'));
  assert.ok(await page.evaluate(() => {
    const color = s => getComputedStyle(document.querySelector(s)).color;
    const secondary = color('[data-product] span');
    return ['[data-product] div','[data-spec] span','.number span','th.sheet-reference'].every(s => color(s) === secondary) &&
      color('[data-spec] strong') === color('.price-pair .sheet-value') && color('[data-spec] strong') !== secondary;
  }));
  const order = ['861207','861205','861201','751081','751078','751074','625028','625012','432913','432911','283405','283402'];
  const productIds = ['100086','100086','100086','100075','100075','100075','100062','100062','100043','100043','100028','100028'];
  assert.deepEqual(await ids(), order.slice(0, 10));
  assert.deepEqual(await page.locator('[data-product] span').allTextContents(), productIds.slice(0,10).map(id => '商品ID ' + id));
  assert.deepEqual(await page.locator('[data-spec] span').allTextContents(), order.slice(0,10).map(id => '规格ID ' + id));
  assert.equal(await page.locator('.grid-box tbody [rowspan]').count(), 0);
  assert.equal(await page.locator('.price-pair .sheet-value.blank').count(), 8);
  assert.equal(await page.locator('.grid-box input').count(), 0);
  assert.equal(await page.locator('tbody td .price-pair').count(), 60);
  assert.ok(await page.locator('tbody td .price-pair').evaluateAll(pairs => pairs.every(pair => {
    const [rate, amount] = pair.children;
    const group = getComputedStyle(pair.closest('td'));
    const missing = Boolean(pair.querySelector('.blank'));
    const [r, g, b] = group.outlineColor.match(/\d+/g).map(Number);
    if (missing !== (group.outlineStyle === 'solid' && group.outlineWidth === '1px' && r > g && r > b)) return false;
    return pair.children.length === 2 && rate.getAttribute('aria-label').includes('系数') &&
      amount.getAttribute('aria-label').includes('门店拿货价') &&
      [rate, amount].every((el, i) => {
        const label = getComputedStyle(el, '::before').content;
        return getComputedStyle(el).backgroundColor === 'rgb(243, 243, 243)' &&
          getComputedStyle(el).outlineStyle === 'none' &&
          (!el.classList.contains('blank') || label.includes(i ? '门店拿货价' : '系数'));
      });
  })));
  await field(0, 3).click();
  assert.ok(await field(0, 3).evaluate(el => {
    const style = getComputedStyle(el);
    const line = parseFloat(style.lineHeight);
    const middle = parseFloat(style.paddingTop) + line / 2;
    return getSelection().isCollapsed && el === document.activeElement && style.textAlign === 'center' &&
      Math.abs(middle - el.clientHeight / 2) < 1 && style.display === 'block';
  }));
  await field(0, 3).screenshot({ path: file('checks/caret.png'), caret: 'initial' });
  await choosePage(2).click();
  assert.deepEqual(await ids(), order.slice(10));
  assert.equal(await page.locator('[data-product="100028"]').count(), 2);
  await choosePage(1).click();
  assert.deepEqual(await ids(), order.slice(0, 10));
  async function chooseSize(size) {
    await pagination.locator('.t-select').click();
    await page.locator('.t-select-option:visible').filter({ hasText: String(size) }).first().click();
    await settle();
  }
  await chooseSize(20);
  assert.deepEqual(await ids(), order);
  assert.equal(await page.locator('.sheet-value').count(), 12 * (1 + 6 * 2));
  assert.equal(await page.locator('[data-source="spec"]').count(), 3);
  assert.equal(await page.locator('[data-source="product"]').count(), 9);
  assert.ok(await page.evaluate(() => {
    const images = [...document.querySelectorAll('[data-source] img')];
    return images[0].src !== images[1].src && images[3].src === images[4].src && images.every(i => i.naturalWidth);
  }));
  await chooseSize(10);
  assert.deepEqual(await ids(), order.slice(0, 10));
  console.log('单行表头、行内编号、成本及指导价、空值提示、整格描红、分页切换正常');
  await toggle.click();
  await page.locator('.sheet-board.expanded').waitFor();
  await page.getByRole('button', { name: '退出全屏' }).waitFor();
  await page.mouse.move(2, 2);
  await snapshot('06-full');
  assert.ok(await field(0, 12).evaluate(el => {
    const box = el.getBoundingClientRect();
    return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === el;
  }));
  await page.locator('.number .price-source-badge').nth(1).click();
  await page.getByText('是否切换为手工价格？').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.t-dialog:visible').waitFor({ state: 'hidden' });
  assert.ok(await page.locator('.sheet-board.expanded').isVisible());
  await page.locator('[aria-label="查看商品详情 861205"]').click();
  await detailView.waitFor();
  await page.keyboard.press('Escape');
  await detailView.waitFor({ state: 'hidden' });
  assert.ok(await page.locator('.sheet-board.expanded').isVisible());
  await toggle.click();
  await page.getByRole('button', { name: '全屏显示' }).waitFor();
  await page.locator('[aria-label="查看商品详情 861205"]').click();
  await detailView.waitFor();
  await page.waitForFunction(() => document.querySelector('.t-drawer__body .product-detail').getBoundingClientRect().right <= innerWidth);
  const detail = await detailView.innerText();
  assert.ok(['图文描述','商品主图1','宝贝详情','白金纹大理石','基础信息','商品名称','商品分类','商品属性',
    '供应商','云石家居','销售信息','销售规格与价格','100086','861205','黑色交叉','1600 × 800',
    '1.35 / 2092.5','1.5 / 2325','F级门店','2.3 / 3565','成本价','指导价','库存','总库存','22'].every(t => detail.includes(t)));
  assert.equal(await detailView.locator('tbody tr .product-meta').count(), 1);
  assert.ok(!/861207|861201/.test(detail));
  await detailView.locator('.product-detail__sales-summary').scrollIntoViewIfNeeded();
  await snapshot('06-detail');
  await page.keyboard.press('Escape');
  await detailView.waitFor({ state: 'hidden' });
  // Wait for the sliding drawer itself to leave the grid before testing hit targets.
  await page.locator('.t-drawer__content-wrapper').waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1120, height: 776 });
  await settle();
  assert.ok(await sheetScroll.evaluate(el => {
    el.scrollTo(10000, 10000);
    return getComputedStyle(el).scrollbarWidth === 'none' && el.scrollLeft > 0 && el.scrollTop > 0;
  }));
  const actionWidth = await page.locator('.grid-box .t-link').first().evaluate(el => el.closest('td').getBoundingClientRect().width);
  assert.ok(actionWidth >= 55 && actionWidth <= 57, '操作列宽度 ' + actionWidth);
  await sheetScroll.evaluate(el => el.scrollTo(0, 0));
  await field(0,0).click();
  const across = Array.from({ length: 12 }, (_, i) => i + 1);
  for (const [i, col] of [...across, ...across.map(n => 12 - n)].entries()) {
    await page.keyboard.press(i < 12 ? 'ArrowRight' : 'ArrowLeft');
    await settle();
    const focus = await field(0, col).evaluate(el => {
      const b = el.getBoundingClientRect();
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      return { active: document.activeElement === el, hit: hit?.getAttribute('data-field') ?? hit?.className };
    });
    assert.deepEqual(focus, { active: true, hit: String(col) });
  }
  await search.focus();
  await page.setViewportSize({ width: 1280, height: 800 });
  await snapshot('checks/06-small');
  await field(0, 0).click();
  for (let r = 1; r < 12; ++r) {
    await page.keyboard.press('ArrowDown');
    assert.ok(await active(r, 0));
  }
  for (let r = 10; r >= 0; --r) {
    await page.keyboard.press('ArrowUp');
    assert.ok(await active(r, 0));
  }
  await settle();
  const unobstructed = await field(0,0).evaluate(el => {
    const b = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  });
  assert.ok(unobstructed, '顶部单元格被遮住');
  await page.locator('.sheet-search input').focus();
  await page.setViewportSize(viewport);
  await settle();
  console.log('排序、缩略图、页内全屏、单规格商品详情、双向滚动和三种视口正常');
  await search.fill('洞石');
  assert.equal(await all.count(), 3);
  await search.fill('100062');
  assert.deepEqual(await ids(), ['625028','625012']);
  await search.fill('861205');
  assert.deepEqual(await ids(), ['861205']);
  await search.fill('不存在的商品');
  await page.getByText('没有符合条件的规格').waitFor();
  await search.fill('');
  await filters.nth(1).click();
  assert.deepEqual(await ids(), ['861207','751081','751074','432913']);
  await filters.nth(2).click();
  assert.equal(await all.count(), 8);
  assert.equal(await page.locator('[data-product]').count(), 8);
  assert.equal(await page.locator('[data-product]').evaluateAll(nodes => new Set(nodes.map(n => n.dataset.product)).size), 3);
  await filters.nth(0).click();
  console.log('组合搜索与两种即时筛选正常');
  await field(2, 2).click();
  for (const [key, r, c] of [
    ['ArrowDown', 3, 2], ['ArrowLeft', 3, 1], ['ArrowLeft', 3, 0], ['ArrowLeft', 3, 0],
    ['ArrowRight', 3, 1], ['ArrowRight', 3, 2], ['ArrowRight', 3, 3], ['ArrowUp', 2, 3],
    ['ArrowRight', 2, 4], ['ArrowDown', 3, 4], ['ArrowLeft', 3, 3], ['ArrowLeft', 3, 2],
    ['ArrowUp', 2, 2], ['Tab', 2, 3], ['Shift+Tab', 2, 2], ['Enter', 3, 2],
  ]) {
    await page.keyboard.press(key);
    assert.ok(await active(r,c), key + ' ' + r + ' ' + c);
  }
  await field(0, 4).click();
  await page.keyboard.type('2416');
  await page.keyboard.press('ArrowLeft');
  assert.ok(await active(0, 3));
  assert.equal(await values(0, 3), '1.51');
  assert.equal(await toggle.count(), 1);
  assert.equal(await save.count(), 1);
  await page.keyboard.press('ArrowRight');
  assert.ok(await active(0, 4));
  await page.keyboard.press('ArrowUp');
  assert.ok(await active(0, 4));
  await field(0, 12).click();
  await page.keyboard.press('ArrowRight');
  assert.ok(await active(0, 12));
  await toggle.click();
  await page.locator('.expanded').waitFor();
  await field(0, 0).click();
  await page.keyboard.type('5200');
  await page.keyboard.press('ArrowRight');
  assert.ok(await active(0, 1));
  assert.equal(await guideSource.innerText(), '手');
  assert.equal(await values(0, 0), '5200.00');
  assert.equal(await firstCost.innerText(), '1,600.00');
  assert.equal(await values(0, 2), '2080.00');
  assert.equal(await values(0, 4), '2416.00');
  await field(3, 1).click();
  await page.keyboard.type('1.25');
  await page.keyboard.press('ArrowRight');
  assert.ok(await active(3, 2));
  await page.keyboard.press('ArrowDown');
  assert.ok(await active(4, 2));
  await page.mouse.move(2, 2);
  await snapshot('06-edit');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '全屏显示' }).waitFor();
  await settle();
  assert.equal(await page.evaluate(() => window.nativeFullscreenCalls), 0);
  assert.equal(await page.locator('.sheet-board.expanded').count(), 0);
  assert.equal(await values(3, 2), '1475.00');
  assert.equal(await values(0, 4), '2416.00');
  await filters.nth(1).click();
  assert.equal(await all.count(), 4);
  await search.fill('100086');
  assert.equal(await all.count(), 1);
  await save.click();
  await page.getByText('已在预览中保存 2 个规格的修改').waitFor();
  await search.fill('');
  assert.deepEqual(await ids(), ['751074','432913']);
  await filters.nth(0).click();
  assert.equal(await values(0, 4), '2416.00');
  assert.equal(await values(3, 1), '1.25');
  assert.equal(await values(1, 2), '2092.50');
  assert.equal(await page.locator('.price-pair .sheet-value.blank').count(), 4);
  assert.equal(await page.locator('.sheet-value.dirty').count(), 0);
  await field(0, 4).click();
  await page.keyboard.type('2300');
  await page.keyboard.press('ArrowDown');
  assert.equal(await values(0, 4), '2300.00');
  assert.ok(await active(1, 4));
  await choosePage(2).click();
  await field(10, 0).click();
  await page.keyboard.type('3200');
  await field(10, 4).click();
  await page.keyboard.type('1250');
  await field(10, 12).click();
  await page.keyboard.type('2520');
  await page.keyboard.press('ArrowLeft');
  assert.ok(await active(10, 11));
  assert.equal(await values(10, 11), '2.40');
  await choosePage(1).click();
  assert.equal(await values(0, 4), '2300.00');
  await choosePage(2).click();
  assert.equal(await values(10, 4), '1250.00');
  assert.equal(await values(10, 0), '3200.00');
  assert.equal(await values(10, 12), '2520.00');
  await save.click();
  await page.getByText('已在预览中保存 2 个规格的修改').last().waitFor();
  assert.equal(await page.locator('.sheet-value.dirty').count(), 0);
  await field(11, 4).click();
  await page.keyboard.press('ArrowDown');
  assert.ok(await active(11, 4));
  await search.fill('100086');
  assert.deepEqual(await ids(), order.slice(0, 3));
  assert.equal(await values(0, 4), '2300.00');
  await page.locator('[aria-label="查看商品详情 861207"]').click();
  await detailView.waitFor();
  const afterSave = await detailView.innerText();
  assert.ok(afterSave.includes('3.25 / 5200'));
  assert.ok(afterSave.includes('861207') && afterSave.includes('2300') && !/861205|861201/.test(afterSave));
  await page.keyboard.press('Escape');
  await detailView.waitFor({ state: 'hidden' });
  await page.locator('.t-drawer__content-wrapper').waitFor({ state: 'hidden' });
  await guideSource.click();
  await page.getByRole('button', { name: '确认更改价格浮动方式' }).click();
  await page.locator('.t-dialog:visible').waitFor({ state: 'hidden' });
  assert.equal(await guideSource.innerText(), '跟');
  assert.equal(await values(0, 0), '4800.00');
  assert.equal(await values(0, 4), '2300.00');
  assert.equal(await firstCost.innerText(), '1,600.00');
  await field(0, 0).click();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('ArrowDown');
  assert.ok(await active(1, 0));
  assert.ok(await field(0, 0).evaluate(el => getComputedStyle(el.closest('td')).outlineStyle === 'solid'));
  await save.click();
  await page.getByText('已在预览中保存 1 个规格的修改').waitFor();
  assert.equal(await values(0, 0), '');
  assert.equal(await values(0, 4), '2300.00');
  console.log('只读成本、指导价录入及恢复跟随、六级导航、跨页部分保存与详情回显正常');
  assert.deepEqual([...errors], []);
} finally {
  if (errors.size) console.error([...errors].slice(0, 5));
  await browser.close();
}
