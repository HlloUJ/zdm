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
  const levels = [...'ABCDEFGHIJ'];
  const lastField = levels.length * 2;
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
  const tierSource = (row, tier) => field(row, 1 + tier * 2).locator('..').locator('.price-source-badge');
  const sourceTexts = row => field(row, 0).locator('xpath=ancestor::tr').locator('.price-source-badge').allInnerTexts();
  const changeSource = async (source, cancel = false) => {
    await source.click();
    await page.getByRole('button', { name: cancel ? '取消' : '确认更改价格浮动方式', exact: true }).click();
    await page.locator('.t-dialog:visible').waitFor({ state: 'hidden' });
  };
  const cursor = () => page.evaluate(() => {
    const selection = getSelection();
    return selection.isCollapsed ? selection.focusOffset : null;
  });
  const hitTarget = locator => locator.evaluate(el => {
    const b = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  });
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
    if (stats.width === viewport.width && stats.expanded) {
      assert.ok(stats.scrollRange > 0);
      assert.ok(await hitTarget(field(0, 12)), '全屏首屏仍应完整显示前六级');
    }
    assert.deepEqual(stats.sizes, ['12px']);
    assert.deepEqual(stats.weights, ['400', '600']);
    assert.ok(stats.spacing.every(n => Math.abs(n - 16) <= 1));
    assert.ok(stats.pair && stats.gap > 0 && stats.gap <= 8);
    assert.deepEqual(stats.widths, stats.expanded ? [52, 79] : [61, 92]);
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
  assert.deepEqual((await filters.allInnerTexts()).map(t => t.trim()), ['全部规格 200', '缺价规格 24']);
  const headers = page.locator('.grid-box thead th');
  assert.equal(await page.locator('.grid-box thead tr').count(), 1);
  assert.deepEqual((await headers.allTextContents()).map(s => s.trim()), [
    '缩略图','商品名称 / 商品ID','规格 / 规格ID','成本/指导价',...levels.map(letter => letter + '级门店'),'操作',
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
  const order = ['861207','861205','861201','751081','751078','751074','625028','625012','432913','432911','283405','283402',
    ...Array.from({ length: 188 }, (_, i) => String(580188 - i))];
  const missingIds = ['861207','751081','751074','432913',
    ...Array.from({ length: 20 }, (_, i) => String(580180 - i * 9))];
  const productIds = ['100086','100086','100086','100075','100075','100075','100062','100062','100043','100043','100028','100028'];
  assert.deepEqual(await ids(), order.slice(0, 10));
  assert.deepEqual(await page.locator('[data-product] span').allTextContents(), productIds.slice(0,10).map(id => '商品ID ' + id));
  assert.deepEqual(await page.locator('[data-spec] span').allTextContents(), order.slice(0,10).map(id => '规格ID ' + id));
  assert.equal(await page.locator('.grid-box tbody [rowspan]').count(), 0);
  assert.equal(await page.locator('.price-pair .sheet-value.blank').count(), 8);
  assert.equal(await page.locator('.grid-box input').count(), 0);
  assert.equal(await page.locator('tbody td .price-pair').count(), 10 * levels.length);
  assert.ok(await page.locator('tbody td .price-pair').evaluateAll(pairs => pairs.every(pair => {
    const [rate, amount] = pair.children;
    const group = getComputedStyle(pair.closest('td'));
    const missing = Boolean(pair.querySelector('.blank'));
    const [r, g, b] = group.outlineColor.match(/\d+/g).map(Number);
    if (missing !== (group.outlineStyle === 'solid' && group.outlineWidth === '1px' && r > g && r > b)) return false;
    const source = pair.querySelector('.price-source-badge');
    return pair.querySelectorAll('.sheet-value').length === 2 && source && !source.disabled &&
      source.getBoundingClientRect().left > amount.getBoundingClientRect().right &&
      rate.getAttribute('aria-label').includes('系数') &&
      amount.getAttribute('aria-label').includes('门店拿货价') &&
      [rate, amount].every((el, i) => {
        const label = getComputedStyle(el, '::before').content;
        return getComputedStyle(el).backgroundColor === 'rgb(243, 243, 243)' &&
          getComputedStyle(el).outlineStyle === 'none' &&
          (!el.classList.contains('blank') || label.includes(i ? '门店拿货价' : '系数'));
      });
  })));
  assert.equal(await page.locator('.price-pair .price-source-badge').count(), 10 * levels.length);
  const sources = (...manual) => Array.from({ length: levels.length + 1 }, (_, i) => manual.includes(i) ? '手' : '跟');
  assert.deepEqual(await sourceTexts(0), sources(2));
  const pending = page.locator('.unsaved');
  await changeSource(tierSource(0, 0), true);
  assert.equal(await tierSource(0, 0).innerText(), '跟');
  assert.equal(await pending.innerText(), '');
  await changeSource(tierSource(0, 0));
  assert.equal(await pending.innerText(), '1 个规格未保存');
  assert.equal(await values(0, 1), '1.30');
  assert.equal(await values(0, 2), '2080.00');
  assert.deepEqual(await sourceTexts(0), sources(1, 2));
  await save.click();
  await page.getByText('已在预览中保存 1 个规格的修改').waitFor();
  await choosePage(2).click();
  await choosePage(1).click();
  assert.equal(await tierSource(0, 0).innerText(), '手');
  assert.equal(await pending.innerText(), '');
  await changeSource(tierSource(0, 0));
  assert.equal(await pending.innerText(), '1 个规格未保存');
  await field(0, 1).click();
  await page.keyboard.type('1.55');
  await page.keyboard.press('Tab');
  assert.equal(await tierSource(0, 0).innerText(), '手');
  assert.equal(await values(0, 2), '2480.00');
  await changeSource(tierSource(0, 0));
  assert.equal(await values(0, 1), '1.30');
  assert.equal(await values(0, 2), '2080.00');
  assert.equal(await values(0, 0), '4800.00');
  assert.equal(await values(0, 4), '');
  await changeSource(tierSource(1, 0));
  assert.equal(await values(1, 1), '1.30');
  assert.equal(await values(1, 2), '2015.00');
  await changeSource(tierSource(0, 1));
  assert.equal(await values(0, 3), '1.50');
  assert.equal(await values(0, 4), '2400.00');
  assert.deepEqual(await sourceTexts(0), sources());
  await open();
  console.log('取消切换、单独保存来源、独立跟随配置重算及空价恢复正常');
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
  assert.deepEqual(await ids(), order.slice(10, 20));
  assert.equal(await page.locator('[data-product="100028"]').count(), 2);
  async function chooseSize(size) {
    await pagination.locator('.t-select').click();
    const options = page.locator('.t-select-option:visible');
    // The native popup can reveal its options on different animation frames.
    await options.nth(2).waitFor();
    assert.deepEqual(await options.allInnerTexts(), ['10 条/页', '20 条/页', '50 条/页']);
    await options.filter({ hasText: String(size) + ' 条/页' }).click();
    await options.first().waitFor({ state: 'hidden' });
    await settle();
    assert.equal(await pagination.locator('.t-pagination__select input').inputValue(), size + ' 条/页');
  }
  async function checkPage(current, size) {
    assert.equal(await pagination.locator('.t-pagination__number.t-is-current').innerText(), String(current));
    assert.deepEqual(await ids(), order.slice((current - 1) * size, current * size));
  }
  await chooseSize(20);
  await checkPage(2, 20);
  await choosePage(10).click();
  await chooseSize(50);
  await checkPage(4, 50);
  await choosePage(1).click();
  await checkPage(1, 50);
  await chooseSize(20);
  assert.deepEqual(await ids(), order.slice(0, 20));
  assert.equal(await page.locator('.sheet-value').count(), 20 * (1 + lastField));
  assert.equal(await page.locator('[data-source="spec"]').count(), 3);
  assert.equal(await page.locator('[data-source="product"]').count(), 17);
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
  assert.equal(await filters.count(), 2);
  await field(0, 12).click();
  await page.keyboard.type('3520');
  await page.keyboard.press('Tab');
  assert.equal(await values(0, 11), '2.20');
  assert.deepEqual(await sourceTexts(0), sources(2, 6));
  await changeSource(tierSource(0, 5));
  assert.equal(await values(0, 12), '3680.00');
  assert.equal(await values(0, 11), '2.30');
  assert.equal(await pending.innerText(), '');
  await sheetScroll.evaluate(el => el.scrollLeft = el.scrollWidth);
  await settle();
  assert.ok(await hitTarget(field(0, lastField)) && await hitTarget(tierSource(0, 9)));
  assert.ok(await hitTarget(page.locator('[data-spec]').first()) && await hitTarget(page.locator('.grid-box .t-link').first()));
  await field(0, lastField).click();
  await page.keyboard.type('4400');
  await page.keyboard.press('ArrowDown');
  assert.equal(await values(0, lastField - 1), '2.75');
  assert.deepEqual(await sourceTexts(0), sources(2, 10));
  await changeSource(tierSource(0, 9));
  assert.equal(await values(0, lastField), '4320.00');
  assert.equal(await values(0, lastField - 1), '2.70');
  assert.equal(await pending.innerText(), '');
  await page.mouse.move(3, 3);
  await sheetScroll.evaluate(el => el.scrollLeft = 0);
  await page.setViewportSize({ width: 2700, height: viewport.height });
  await settle();
  assert.ok(await sheetScroll.evaluate(el => el.scrollWidth === el.clientWidth));
  assert.ok(await hitTarget(tierSource(0, 9)) && await hitTarget(field(0, 0)));
  await page.screenshot({ path: file('checks/06-ten.png'), animations: 'disabled' });
  await page.setViewportSize(viewport);
  await settle();
  const expanded = page.locator('.sheet-board.expanded');
  const toolbar = expanded.locator('.zdm-admin-list-layout__toolbar');
  const fixedHeader = expanded.locator('.t-table__affixed-header-elm');
  async function checkHeader(level) {
    const aligned = await fixedHeader.evaluate((header, name) => {
      const toolbar = document.querySelector('.zdm-admin-list-layout__toolbar').getBoundingClientRect();
      const body = document.querySelector('.grid-box .t-table__content');
      const cells = body.querySelector('tbody tr').cells;
      const titles = [...header.querySelectorAll('th')];
      const title = titles.find(th => th.innerText.trim() === name);
      const box = title.getBoundingClientRect();
      return Math.abs(header.getBoundingClientRect().top - toolbar.bottom) < 1 &&
        header.scrollLeft === body.scrollLeft && getComputedStyle(header).scrollbarWidth === 'none' &&
        title.contains(document.elementFromPoint(box.left + box.width / 2, box.bottom - 2)) &&
        titles.length === cells.length && titles.every((th, i) => {
          const head = th.getBoundingClientRect();
          const cell = cells[i].getBoundingClientRect();
          return Math.abs(head.left - cell.left) < 1 && Math.abs(head.right - cell.right) < 1;
        });
    }, level + '级门店');
    assert.ok(aligned, level + '级表头应在工具栏下完整显示，所有列与数据对齐');
  }
  async function checkHighlight(row, column) {
    const valid = await field(row, column).evaluate(el => {
      const grid = el.closest('.grid-box');
      const td = el.closest('td');
      const index = td.cellIndex;
      const header = grid.querySelector('.t-table__affixed-header-elm thead tr');
      const rows = [...grid.querySelectorAll('tbody tr')];
      const tint = getComputedStyle(td).backgroundColor;
      const pixel = document.createElement('canvas').getContext('2d');
      pixel.fillStyle = tint;
      pixel.fillRect(0, 0, 1, 1);
      if (pixel.getImageData(0, 0, 1, 1).data.join() !== '248,248,248,255') return false;
      const isGray = cell => getComputedStyle(cell).backgroundColor === tint;
      return isGray(header.cells[index]) && [...td.parentElement.cells].every(isGray) &&
        rows.every(tr => isGray(tr.cells[index])) &&
        rows.filter(tr => isGray(tr.cells[0])).length === 1 &&
        [...header.cells].filter(isGray).length === 1;
    });
    assert.ok(valid, '浅灰色应仅跟随当前行列 ' + row + '/' + column);
  }
  for (const size of [20, 50]) {
    await chooseSize(size);
    assert.deepEqual(await ids(), order.slice(0, size));
    assert.equal(await page.locator('.price-pair .price-source-badge').count(), size * levels.length);
    assert.ok(await sheetScroll.evaluate(el => el.scrollHeight === el.clientHeight && !el.scrollTop));
    assert.ok(await expanded.evaluate(el => {
      el.scrollTop = el.scrollHeight;
      return el.scrollTop > 0 && getComputedStyle(el).scrollbarWidth === 'none';
    }));
    await settle();
    assert.equal((await toolbar.boundingBox()).y, 0);
    await checkHeader('A');
    for (const target of [search, filters.nth(1), save, toggle, field(size - 1, 12), pagination]) {
      assert.ok(await hitTarget(target), '全屏滚动后控件被遮挡 ' + target);
    }
  }
  await page.mouse.move(3, 3);
  // Start the scrolled preview at a complete row, with the last row and pager still visible.
  await expanded.evaluate(el => {
    const rowHeight = el.querySelector('.t-table__content tbody tr').getBoundingClientRect().height;
    el.scrollTop -= el.scrollTop % rowHeight;
  });
  await settle();
  await field(43, 6).hover();
  await checkHighlight(43, 6);
  await field(43, 6).click();
  await page.keyboard.press('ArrowDown');
  await checkHighlight(44, 6);
  await page.keyboard.press('ArrowRight');
  await checkHighlight(44, 7);
  await page.keyboard.press('Tab');
  await checkHighlight(44, 8);
  await field(47, 7).hover();
  await checkHighlight(47, 7);
  assert.ok(await field(47, 7).evaluate(el => getComputedStyle(el.closest('td')).outlineStyle === 'solid'));
  await page.mouse.move(3, 3);
  await checkHighlight(44, 8);
  await page.screenshot({ path: file('06-sticky.png'), animations: 'disabled' });
  await field(49, 12).click();
  await page.mouse.move(3, 3);
  for (let i = 12; i < lastField; i++) await page.keyboard.press('ArrowRight');
  await settle();
  assert.ok(await active(49, lastField) && await hitTarget(field(49, lastField)));
  await checkHeader('J');
  await checkHighlight(49, lastField);
  await page.keyboard.press('ArrowDown');
  assert.ok(await active(50, lastField));
  await checkHighlight(50, lastField);
  await page.keyboard.press('ArrowUp');
  await settle();
  assert.ok(await active(49, lastField));
  await checkHighlight(49, lastField);
  await checkHeader('J');
  const seen = await ids();
  const products = new Set();
  for (let index = 1; index <= 4; index++) {
    if (index > 1) {
      await choosePage(index).click();
      await settle();
      assert.equal(await expanded.evaluate(el => el.scrollTop), 0);
      seen.push(...await ids());
    }
    for (const id of await page.locator('[data-product]').evaluateAll(nodes => nodes.map(el => el.dataset.product))) products.add(id);
    assert.equal(await all.count(), 50);
  }
  assert.equal(products.size, 52);
  assert.equal(new Set(seen).size, 200);
  assert.deepEqual(seen, order);
  await expanded.evaluate(el => el.scrollTop = el.scrollHeight);
  await sheetScroll.evaluate(el => el.scrollLeft = el.scrollWidth);
  await settle();
  await checkHeader('J');
  await field(199, lastField).click();
  await checkHighlight(199, lastField);
  await page.keyboard.press('ArrowDown');
  assert.ok(await active(199, lastField));
  await page.keyboard.press('ArrowRight');
  assert.ok(await active(199, lastField));
  await chooseSize(20);
  await checkPage(4, 20);
  await chooseSize(50);
  await checkPage(4, 50);
  await choosePage(1).click();
  await settle();
  await expanded.evaluate(el => el.scrollTop = el.scrollHeight);
  await field(49, 2).click();
  for (let row = 48; row >= 0; row--) {
    await page.keyboard.press('ArrowUp');
    if (row === 25) {
      await settle();
      await checkHeader('A');
      assert.ok((await field(row, 2).boundingBox()).y >= (await fixedHeader.boundingBox()).y +
        (await fixedHeader.boundingBox()).height, '向上录入时表头遮挡单元格');
    }
  }
  assert.ok(await active(0, 2) && await hitTarget(field(0, 2)), '吸顶栏遮挡当前录入项');
  await chooseSize(10);
  assert.deepEqual(await ids(), order.slice(0, 10));
  assert.equal(await expanded.evaluate(el => el.scrollTop), 0);
  console.log('200 个规格分四页，10 级门店，首尾定位、全屏纵向滚动、工具栏与表头吸顶、横向列对齐和末级价格恢复正常');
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
  assert.equal(await page.locator('.grid-box .t-table__affixed-header-elm').count(), 0);
  assert.equal(await page.locator('[data-active-row], [data-active-column]').count(), 0);
  console.log('鼠标、方向键与 Tab 的浅灰色行列高亮、跨页跟随和退出还原正常');
  const detailLink = page.locator('[aria-label="查看商品详情 861205"]');
  const restingColor = await detailLink.evaluate(el => getComputedStyle(el).color);
  await detailLink.hover();
  const hover = await detailLink.evaluate(async el => {
    await Promise.all(el.getAnimations().map(animation => animation.finished));
    const css = getComputedStyle(el);
    return { color: css.color, decoration: css.textDecorationLine, after: getComputedStyle(el, '::after').content };
  });
  assert.notEqual(hover.color, restingColor);
  assert.equal(hover.decoration, 'none');
  assert.equal(hover.after, 'none');
  await detailLink.click();
  await detailView.waitFor();
  await page.waitForFunction(() => document.querySelector('.t-drawer__body .product-detail').getBoundingClientRect().right <= innerWidth);
  const detail = await detailView.innerText();
  assert.ok(['图文描述','商品主图1','宝贝详情','白金纹大理石','基础信息','商品名称','商品分类','商品属性',
    '供应商','云石家居','规格属性','100086','款式','黑色交叉','尺寸','1600 × 800 mm'].every(t => detail.includes(t)));
  const specTable = detailView.locator('.spec-attributes table');
  assert.equal(await specTable.count(), 1);
  assert.deepEqual((await specTable.locator('td,th').allInnerTexts()).map(t => t.trim()),
    ['款式', '黑色交叉', '尺寸', '1600 × 800 mm']);
  assert.ok(!/861207|861201|哑黑梯形|香槟金|级门店|成本价|指导价|库存|销售规格与价格|销售信息/.test(detail));
  assert.equal(await detailView.locator('.sales-fullscreen-toolbar, .price-source-badge').count(), 0);
  await specTable.scrollIntoViewIfNeeded();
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
  const across = Array.from({ length: lastField }, (_, i) => i + 1);
  for (const [i, col] of [...across, ...across.map(n => lastField - n)].entries()) {
    await page.keyboard.press(i < lastField ? 'ArrowRight' : 'ArrowLeft');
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
  console.log('分页保持或回退页码、详情悬停变色无下划线、单规格详情及双向滚动正常');
  await search.fill('米色洞石');
  assert.equal(await all.count(), 3);
  await search.fill('100062');
  assert.deepEqual(await ids(), ['625028','625012']);
  await search.fill('861205');
  assert.deepEqual(await ids(), ['861205']);
  await search.fill('不存在的商品');
  await page.getByText('没有符合条件的规格').waitFor();
  await search.fill('');
  await filters.nth(1).click();
  assert.deepEqual(await ids(), missingIds.slice(0, 10));
  assert.equal(await filters.count(), 2);
  await filters.nth(0).click();
  console.log('组合搜索与缺价规格筛选正常');
  await field(0, 2).click();
  await field(0, 2).evaluate(el => getSelection().collapse(el.firstChild, 3));
  for (const [key, offset] of [['ArrowLeft', 2], ['ArrowRight', 3], ['ArrowLeft', 2], ['ArrowLeft', 1], ['ArrowLeft', 0]]) {
    await page.keyboard.press(key);
    assert.ok(await active(0, 2));
    assert.equal(await cursor(), offset);
  }
  await page.keyboard.press('ArrowLeft');
  assert.ok(await active(0, 1));
  await page.keyboard.press('ArrowRight');
  assert.ok(await active(0, 2));
  await field(0, 2).evaluate(el => getSelection().collapse(el.firstChild, el.textContent.length - 1));
  await page.keyboard.press('ArrowRight');
  assert.ok(await active(0, 2));
  assert.equal(await cursor(), '2080.00'.length);
  await page.keyboard.press('ArrowRight');
  assert.ok(await active(0, 3));
  await page.keyboard.press('ArrowLeft');
  assert.ok(await active(0, 2));
  await field(0, 2).evaluate(el => getSelection().collapse(el.firstChild, 3));
  await page.keyboard.press('Shift+ArrowRight');
  assert.equal(await page.evaluate(() => getSelection().toString()), '0');
  await page.keyboard.press('ArrowLeft');
  assert.ok(await active(0, 2));
  assert.equal(await cursor(), 3);
  console.log('数字内光标、左右边界、跨门店移动和局部选区正常');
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
  assert.ok(await active(0, 4));
  assert.equal(await cursor(), 3);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');
  assert.ok(await active(0, 3));
  assert.equal(await values(0, 3), '1.51');
  assert.equal(await toggle.count(), 1);
  assert.equal(await save.count(), 1);
  await page.keyboard.press('ArrowRight');
  assert.ok(await active(0, 4));
  await page.keyboard.press('ArrowUp');
  assert.ok(await active(0, 4));
  await sheetScroll.evaluate(el => el.scrollLeft = el.scrollWidth);
  await field(0, lastField).click();
  await page.keyboard.press('ArrowRight');
  assert.ok(await active(0, lastField));
  await sheetScroll.evaluate(el => el.scrollLeft = 0);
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
  assert.deepEqual(await ids(), missingIds.slice(0, 10));
  assert.equal(await filters.nth(1).innerText(), '缺价规格 24');
  await search.fill('100086');
  assert.equal(await all.count(), 1);
  await save.click();
  await page.getByText('已在预览中保存 2 个规格的修改').waitFor();
  await search.fill('');
  assert.deepEqual(await ids(), missingIds.slice(2, 12));
  assert.equal(await filters.nth(1).innerText(), '缺价规格 22');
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
  await page.keyboard.press('Home');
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
  assert.ok(await active(12, 4));
  await search.fill('100086');
  assert.deepEqual(await ids(), order.slice(0, 3));
  assert.equal(await values(0, 4), '2300.00');
  await page.locator('[aria-label="查看商品详情 861207"]').click();
  await detailView.waitFor();
  const afterSave = await detailView.innerText();
  assert.ok(afterSave.includes('香槟金 U 形') && afterSave.includes('1800 × 900 mm'));
  assert.ok(!/5200|2300|黑色交叉|哑黑梯形|级门店|库存/.test(afterSave));
  assert.equal(await values(0, 0), '5200.00');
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
  console.log('只读成本、指导价录入及恢复跟随、十级导航、跨页部分保存与详情回显正常');
  assert.deepEqual([...errors], []);
} finally {
  if (errors.size) console.error([...errors].slice(0, 5));
  await browser.close();
}
