import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { checkInteractions, checkSelectedPreview } from './interactions.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'review');
const variants = JSON.parse(await readFile(path.join(here, 'variants.json'), 'utf8'));
const requested = process.argv[2];
const targets = requested ? variants.filter(item => item.id === requested) : variants;
if (!targets.length) throw Error('未找到指定的效果图方案');
if (requested) {
  const previous = JSON.parse(await readFile(path.join(out, 'render.json'), 'utf8'));
  for (const variant of variants.filter(item => item.id !== requested))
    variant.full = previous.files.find(item => item.id === variant.id)?.full;
}
const viewport = { width: 1536, height: 960 };
const scale = 1.5;
const address = pathToFileURL(path.join(out, 'preview.html')).href;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
try {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, locale: 'zh-CN', reducedMotion: 'reduce', offline: true });
  const page = await context.newPage();
  const errors = [];
  const remote = [];
  page.on('pageerror', error => { errors.push(String(error)); console.error(String(error)); });
  page.on('console', message => {
    if (message.type() === 'error') { errors.push(message.text()); console.error(message.text()); }
  });
  page.on('request', request => { if (/^https?:/.test(request.url())) remote.push(request.url()); });
  for (const variant of targets) {
    await page.goto(address + '?v=' + variant.id);
    const main = page.locator('main[data-layout="' + variant.id + '"]');
    await main.waitFor({ timeout: 12000 });
    await main.getByText('云白岩板餐桌', { exact: true }).first().waitFor();
    await main.getByText(variant.id === '01' ? '无组合价' : '部分商品缺价，无组合价', { exact: true }).first().waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images, image => image.decode()));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    if (variant.id === '01') {
      assert.ok(await main.locator('.bh-member--unavailable').count() > 0);
      assert.equal(await main.getByText(/^(已删除|已停用|已启用)$/).count(), 0);
    } else {
      assert.ok(await main.getByText('已删除', { exact: true }).count() > 0);
      assert.ok(await main.getByText('已停用', { exact: true }).count() >= 2);
    }
    const range = variant.id === '01' ? '¥4,140.00～4,540.00' : '¥3,540.00–3,940.00';
    assert.equal(await main.getByText(range, { exact: true }).count() > 0, true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: path.join(out, variant.id + '.png'), animations: 'disabled' });
    if (await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 4)) {
      variant.full = variant.id + '-full.png';
      await page.screenshot({ path: path.join(out, variant.full), fullPage: true, animations: 'disabled' });
    }
    console.log(variant.id, variant.title, '已渲染');
  }
  if (!requested || requested === '01') await checkSelectedPreview(page, address, {
    hoverImage: path.join(out, '01-tooltip.png'), unavailableImage: path.join(out, '01-unavailable.png'),
    recycledProductImage: path.join(out, '01-recycled-product.png'),
    missingPriceImage: path.join(out, '01-missing-price.png'),
    recycleImage: path.join(out, '01-recycle.png'), confirmationImage: path.join(out, '01-confirm.png'),
    productDetailImage: path.join(out, '01-product-detail.png'), emptySearchImage: path.join(out, '01-search-empty.png'),
    searchResultsImage: path.join(out, '01-search-results.png'),
  });
  if (!requested) await checkInteractions(page, address);
  const gallery = await readFile(path.join(here, 'gallery.html'), 'utf8');
  await writeFile(path.join(out, 'index.html'), gallery.replace('/* variants */', () => JSON.stringify(variants)));
  await page.goto(pathToFileURL(path.join(out, 'index.html')).href + '#' + targets[0].id);
  await page.locator('#shot').evaluate(image => image.decode());
  assert.equal(await page.locator('#shot').getAttribute('src'), targets[0].id + '.png');
  assert.deepEqual(remote, [], '预览不应发起网络请求');
  assert.deepEqual(errors, [], '页面产生异常');
  await writeFile(path.join(out, 'render.json'), JSON.stringify({
    title: '组合套装管理首页', version: 34, viewport, deviceScaleFactor: scale, zoom: '100%',
    browser: 'Chrome ' + browser.version(), locale: 'zh-CN', state: '全部页签 7 套，按创建时间倒序。勾选套装后可批量上架或批量删除。',
    selected: { id: '01', revision: 34, baseline: '710bc3e', tooltip: '01-tooltip.png', missingPrice: '01-missing-price.png',
      unavailable: '01-unavailable.png', recycle: '01-recycle.png', confirmation: '01-confirm.png',
      productDetail: '01-product-detail.png', emptySearch: '01-search-empty.png', recycledProduct: '01-recycled-product.png',
      searchResults: '01-search-results.png' },
    files: variants.map(item => ({ id: item.id, title: item.title, png: item.id + '.png', full: item.full })),
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
