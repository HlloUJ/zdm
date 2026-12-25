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
  const active = (r, c) => field(r, c).evaluate(el => document.activeElement === el);
  const ids = () => all.evaluateAll(nodes => nodes.map(node => node.dataset.spec));
  const values = async (r, c) => (await field(r, c).innerText()).trim().replace(/,/g, '');
  async function snapshot(name) {
    await settle();
    await page.screenshot({ path: file(name + '.png'), animations: 'disabled' });
    const stats = await page.evaluate(() => {
      const box = sel => document.querySelector(sel).getBoundingClientRect();
      const first = box('[data-field="0"]');
      const td = document.querySelector('[data-field="0"]').closest('td').getBoundingClientRect();
      const rate = document.querySelector('[data-field="0"]');
      const amount = document.querySelector('[data-field="1"]');
      const link = document.querySelector('.grid-box .t-link');
      const action = link.closest('td').getBoundingClientRect();
      const spacing = [link.getBoundingClientRect().left - action.left, action.right - link.getBoundingClientRect().right];
      const font = sel => getComputedStyle(document.querySelector(sel));
      const texts = document.querySelectorAll('.grid-box th, .grid-box .identity > *, .number, .sheet-value, .grid-box .t-link');
      const sheet = box('.sheet-board');
      return {
        native: window.nativeFullscreenCalls || !!document.fullscreenElement,
        expanded: !!document.querySelector('.sheet-board.expanded'),
        fillsPage: sheet.top === 0 && sheet.left === 0 && sheet.width === innerWidth && sheet.height === innerHeight,
        sizes: [...new Set([...texts].map(el => getComputedStyle(el).fontSize))],
        weights: [font('[data-product] > :first-child').fontWeight, font('[data-spec] > :first-child').fontWeight],
        spacing: spacing.map(Math.round),
        pair: rate.closest('td') === amount.closest('td') && rate.closest('td').querySelectorAll('.sheet-value').length === 2,
        gap: amount.getBoundingClientRect().left - first.right,
        width: innerWidth, overflow: document.documentElement.scrollWidth - innerWidth,
        cell: [Math.round(first.width), Math.round(first.height)], td: [Math.round(td.width), Math.round(td.height)],
        last: Math.round(box('.grid-box .t-link').right), blank: document.querySelectorAll('.sheet-value.blank').length,
      };
    });
    console.log(name, JSON.stringify(stats));
    assert.equal(stats.native, false);
    assert.equal(stats.expanded, stats.fillsPage);
    assert.deepEqual(stats.sizes, ['12px']);
    assert.deepEqual(stats.weights, ['400', '600']);
    assert.ok(stats.spacing.every(n => Math.abs(n - 16) <= 1));
    assert.ok(stats.pair && stats.gap > 0 && stats.gap <= 8);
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
  assert.equal(await page.locator('tbody td .price-pair').count(), 24);
  assert.ok(await page.locator('tbody td .price-pair').evaluateAll(pairs => pairs.every(pair => {
    const [rate, amount] = pair.children;
    return pair.children.length === 2 && rate.getAttribute('aria-label').includes('系数') &&
      amount.getAttribute('aria-label').includes('价格') &&
      [rate, amount].every(el => getComputedStyle(el).backgroundColor === 'rgb(243, 243, 243)');
  })));
  assert.ok(await page.locator('.sheet-value.blank').evaluateAll(items =>
    items.every(el => {
      const style = getComputedStyle(el);
      const [r, g, b] = style.outlineColor.match(/\d+/g).map(Number);
      return style.outlineWidth === '1px' && r > g && r > b;
    })));
  assert.deepEqual(await ids(), ['861207','861205','861201','751081','751078','751074','625028','625012','432913','432911','283405','283402']);
  assert.equal(await page.locator('[data-product]').count(), 5);
  assert.equal(await page.locator('.sheet-value.blank').count(), 8);
  assert.equal(await page.locator('.sheet-value').count(), 48);
  assert.equal(await page.locator('.grid-box input').count(), 0);
  assert.equal(await page.locator('[data-source="spec"]').count(), 3);
  assert.equal(await page.locator('[data-source="product"]').count(), 9);
  assert.ok(await page.evaluate(() => {
    const images = [...document.querySelectorAll('[data-source] img')];
    return images[0].src !== images[1].src && images[3].src === images[4].src && images.every(i => i.naturalWidth);
  }));
  await toggle.click();
  await page.locator('.sheet-board.expanded').waitFor();
  await page.getByRole('button', { name: '退出全屏' }).waitFor();
  await snapshot('06-full');
  await page.locator('[aria-label="查看商品详情 861205"]').click();
  await page.locator('.detail-view').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.detail-view').waitFor({ state: 'hidden' });
  assert.ok(await page.locator('.sheet-board.expanded').isVisible());
  await toggle.click();
  await page.getByRole('button', { name: '全屏显示' }).waitFor();
  await page.locator('[aria-label="查看商品详情 861205"]').click();
  await page.locator('.detail-view').waitFor();
  await page.waitForFunction(() => document.querySelector('.detail-view').getBoundingClientRect().right <= innerWidth);
  const detail = await page.locator('.detail-view').innerText();
  assert.ok(['商品属性', '规格属性', '100086', '861205', '黑色交叉', '1600 × 800'].every(t => detail.includes(t)));
  assert.ok(!/861207|861201/.test(detail));
  await snapshot('06-detail');
  await page.keyboard.press('Escape');
  await page.locator('.detail-view').waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await snapshot('checks/06-small');
  await field(0, 1).click();
  for (let r = 1; r < 12; ++r) {
    await page.keyboard.press('ArrowDown');
    assert.ok(await active(r, 1));
  }
  for (let r = 10; r >= 0; --r) {
    await page.keyboard.press('ArrowUp');
    assert.ok(await active(r, 1));
  }
  await settle();
  const unobstructed = await field(0,1).evaluate(el => {
    const b = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  });
  assert.ok(unobstructed, '顶部单元格被遮住');
  await page.locator('.sheet-search input').focus();
  await page.setViewportSize(viewport);
  await settle();
  console.log('商品与规格排序、图片、全屏按钮、详情和两种视口正常');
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
  assert.equal(await page.locator('[data-product]').count(), 3);
  await filters.nth(0).click();
  console.log('组合搜索与两种即时筛选正常');
  await field(2, 1).click();
  for (const [key, r, c] of [
    ['ArrowDown', 3, 1], ['ArrowLeft', 3, 0], ['ArrowLeft', 3, 0], ['ArrowRight', 3, 1],
    ['ArrowRight', 3, 2], ['ArrowUp', 2, 2], ['ArrowRight', 2, 3], ['ArrowDown', 3, 3],
    ['ArrowLeft', 3, 2], ['ArrowLeft', 3, 1], ['ArrowUp', 2, 1], ['Tab', 2, 2], ['Shift+Tab', 2, 1], ['Enter', 3, 1],
  ]) {
    await page.keyboard.press(key);
    assert.ok(await active(r,c), key + ' ' + r + ' ' + c);
  }
  await field(0, 3).click();
  await page.keyboard.type('2416');
  await page.keyboard.press('ArrowLeft');
  assert.ok(await active(0, 2));
  assert.equal(await values(0,2), '1.51');
  assert.equal(await toggle.count(), 1);
  assert.equal(await save.count(), 1);
  await page.keyboard.press('ArrowRight');
  assert.ok(await active(0,3));
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight');
  assert.ok(await active(0,3));
  await toggle.click();
  await page.locator('.expanded').waitFor();
  await field(3,0).click();
  await page.keyboard.type('1.25');
  await page.keyboard.press('ArrowRight');
  assert.ok(await active(3,1));
  await page.keyboard.press('ArrowDown');
  assert.ok(await active(4,1));
  await page.mouse.move(2, 2);
  await snapshot('06-edit');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '全屏显示' }).waitFor();
  await settle();
  assert.equal(await page.evaluate(() => window.nativeFullscreenCalls), 0);
  assert.equal(await page.locator('.sheet-board.expanded').count(), 0);
  assert.equal(await values(3,1), '1475.00');
  assert.equal(await values(0,3), '2416.00');
  await filters.nth(1).click();
  assert.equal(await all.count(), 4);
  await search.fill('100086');
  assert.equal(await all.count(), 1);
  await save.click();
  await page.getByText('已在预览中保存 2 个规格的修改').waitFor();
  await search.fill('');
  assert.deepEqual(await ids(), ['751074','432913']);
  await filters.nth(0).click();
  assert.equal(await values(0,3), '2416.00');
  assert.equal(await values(3,0), '1.25');
  assert.equal(await values(1,1), '2092.50');
  assert.equal(await page.locator('.sheet-value.blank').count(), 4);
  assert.equal(await page.locator('.sheet-value.dirty').count(), 0);
  await field(0,3).click();
  await page.keyboard.type('2300');
  await page.keyboard.press('ArrowDown');
  assert.equal(await values(0,3), '2300.00');
  assert.ok(await active(1,3));
  await field(11,3).click();
  await page.keyboard.press('ArrowDown');
  assert.ok(await active(11,3));
  console.log('四向移动、边界、联动、Esc、跨筛选保留、部分保存正常');
  assert.deepEqual([...errors], []);
} finally {
  if (errors.size) console.error([...errors].slice(0, 5));
  await browser.close();
}
