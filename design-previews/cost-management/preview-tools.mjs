import { chromium } from 'playwright';
import assert from 'node:assert/strict';

export const viewport = { width: 1560, height: 960 };
export const ids = ['finished', 'accessory', 'slab'];
export const menuNames = ['成品现货成本价管理', '配件成本价管理', '大板成本价管理'];
export async function openPreview(run, query = '') {
  const browser = await chromium.launch({ headless: true, args: ['--disable-gpu', '--disable-partial-raster', '--num-raster-threads=1', '--force-color-profile=srgb'] });
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: 'zh-CN', offline: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(6000);
  const faults = [];
  page.on('pageerror', error => { console.error(error.message); faults.push(error.message); });
  page.on('request', request => { if (/^https?:/.test(request.url())) faults.push(request.url()); });
  page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text().slice(0, 260)); });
  try {
    await page.goto(new URL('./review/index.html' + query,import.meta.url).href);
    await page.waitForSelector('.cost-grid .sheet-value');
    await settle(page);
    await run(page, browser.version());
    assert.deepEqual(faults, []);
  } finally { await browser.close(); }
}
// Open the exact standalone URL for each plate, without carrying the previous layout's painted layers.
export async function openPlate(page, kind, plan) {
  const url = new URL('./review/index.html?raw&plan=' + plan + '&kind=' + kind, import.meta.url);
  await page.goto(url.href);
  await page.waitForSelector('[data-plan="' + plan + '"] [data-cost-key^="' + kind + '-"]');
  await settle(page);
}
export async function settle(page) {
  await page.mouse.move(1,1);
  await page.evaluate(async () => {
    const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await paint();
    await document.fonts.ready;
    await Promise.all([...document.images].map(img => img.decode()));
    await paint();
    await Promise.allSettled(document.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished));
    await document.fonts.ready;
    await paint();
  });
}
export async function inspect(page) {
  return page.evaluate(() => {
    const q = selector => document.querySelector(selector);
    const overflow = [...document.querySelectorAll('.label-stack > *, .audit, .sheet-value, .menu-level-three-item .t-menu__content')]
      .filter(n => n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 1).map(n => n.textContent);
    const list = q('.cost-grid'), main = q('main');
    return { overflow: [...new Set(overflow)].slice(0,5), xOverflow: document.documentElement.scrollWidth - innerWidth,
      listScroll: list.scrollWidth - list.clientWidth, visibleHeight: list.clientHeight,
      main: main.clientWidth, rows: list.querySelectorAll('[data-cost-key]').length };
  });
}
