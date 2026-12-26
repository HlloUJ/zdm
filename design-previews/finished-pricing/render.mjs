import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const url = name => new URL('review/' + name, import.meta.url);
const file = name => fileURLToPath(url(name));
const browser = await chromium.launch({ headless: true });
const errors = new Set();
const checks = process.argv.includes('--checks');
const viewport = { width: 1600, height: 1000 };
const expectFields = [36, 12, 3, 12, 12];
console.log(browser.version(), viewport);
try {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, reducedMotion: 'reduce', locale: 'zh-CN' });
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.add(error.message));
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.add(r.url().slice(0, 120)); });
  page.on('console', message => {
    if (message.type() === 'error') errors.add(message.text().slice(0, 200));
  });
  await page.context().setOffline(true);
  async function settle() {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('img, image')].map(el => {
        const img = new Image();
        img.src = el.src || el.href.baseVal;
        return img.decode();
      }));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  }
  async function open(n, clean = true) {
    await page.goto('about:blank');
    await page.goto(url('index.html' + (clean ? '?page' : '') + '#' + n).href);
    await page.locator('[data-design="' + n + '"]').waitFor();
    await settle();
  }
  async function inspect(n) {
    const info = await page.evaluate(() => {
      const q = sel => document.querySelector(sel);
      const elrect = sel => q(sel)?.getBoundingClientRect();
      const first = elrect('.amount input');
      const sticky = elrect('.savebar');
      const button = q('.savebar button');
      const hit = button.getBoundingClientRect();
      const safe = button.contains(document.elementFromPoint(hit.left + hit.width / 2, hit.top + hit.height / 2));
      const visible = [...document.querySelectorAll('.amount input')].filter(el =>
        el.getBoundingClientRect().bottom < sticky.top && el.getBoundingClientRect().right <= innerWidth);
      return {
        design: q('[data-design]').dataset.design, prices: document.querySelectorAll('[data-price]').length,
        reachable: safe, visible: visible.length, top: Math.round(first?.top), footer: Math.round(sticky.top),
        scroll: document.documentElement.scrollWidth - innerWidth, height: document.documentElement.scrollHeight,
        table: q('.t-table__content')?.clientWidth, content: q('.t-table__content')?.scrollWidth,
      };
    });
    console.log('0' + n, info.prices, '个价格位，首个输入位', info.top, '保存入口可用', info.reachable);
    assert.ok(info.reachable, JSON.stringify(info));
    if (info.table) assert.ok(info.content <= info.table + 1, JSON.stringify(info));
    assert.equal(info.design, String(n));
    assert.equal(info.prices, expectFields[n - 1]);
    assert.ok(info.top < info.footer);
    assert.ok(info.scroll <= 0);
  }
  for (let n = 1; n <= 5; n++) {
    await open(n);
    await page.screenshot({ path: file('0' + n + '.png'), animations: 'disabled' });
    await inspect(n);
  }
  if (checks) {
    await mkdir(file('checks'), { recursive: true });
    await page.setViewportSize({ width: 1280, height: 800 });
    for (let n = 1; n <= 5; n++) {
      await open(n, false);
      await inspect(n);
      await page.screenshot({ path: file('checks/small-' + n + '.png'), animations: 'disabled' });
    }
    await page.setViewportSize(viewport);
    const { exercise } = await import('./interactions.mjs');
    await exercise({ page, open, settle, file });
  }
  assert.deepEqual([...errors], []);
} finally {
  if (errors.size) console.error([...errors].slice(0, 6));
  await browser.close();
}
