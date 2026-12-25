import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const url = path => new URL('review/' + path, import.meta.url);
const file = name => fileURLToPath(url(name));
const viewport = { width: 1745, height: 860 };
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: 'zh-CN', reducedMotion: 'reduce' });
  const errors = new Set();
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.add(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.add(m.text().slice(0, 240)); });
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.add(r.url().slice(0, 120)); });
  await page.context().setOffline(true);
  // Check the ID supplied by the real copy button without touching the user's clipboard.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copiedId = text; } } });
  });
  const settle = async () => {
    await page.mouse.move(0, 0);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(img => img.decode()));
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      await Promise.all(document.getAnimations().filter(x => x instanceof CSSTransition).map(a => a.finished.catch(() => {})));
    });
  };
  const drawer = page.locator('.t-drawer--open');
  const content = drawer.locator('.sheet-product');
  const picture = content.locator('.product-photo');
  const choices = drawer.locator('.detail-review .t-radio-button');
  const preview = page.locator('.t-dialog.zdm-media-preview:visible');
  const panel = drawer.locator('.t-drawer__content-wrapper');
  const body = drawer.locator('.t-drawer__body');
  const sales = content.locator('[data-group="sales"]');
  const basic = content.locator('[data-group="basic"]');
  const capture = async name => panel.screenshot({ path: file('07-adaptive-' + name + '.png'), animations: 'disabled' });
  const check = async (sku, salesCount, basicCount, sample) => {
    await content.getByText('规格ID ' + sku, { exact: true }).waitFor();
    await settle();
    const current = await content.innerText();
    assert.ok(['商品ID', '基础信息', '商品分类', '供应商', '规格属性', '商品属性', '图文描述', '宝贝详情', sample].every(t => current.includes(t)));
    assert.ok(!/级门店|拿货价|指导价|库存|成本价|销售规格与价格/.test(current));
    assert.equal(await sales.locator('.field-label').count(), salesCount);
    assert.equal(await basic.locator('.field-label').count(), basicCount);
    assert.ok(await body.evaluate(node => node.scrollWidth <= node.clientWidth && node.scrollTop === 0));
    assert.ok(await content.locator('td').evaluateAll(cells => cells.every(el => el.scrollWidth <= el.clientWidth + 1)));
    assert.ok(await drawer.evaluate(el => {
      const rect = s => el.querySelector(s).getBoundingClientRect();
      const options = el.querySelector('.detail-review .t-radio-group');
      return (!options || options.getBoundingClientRect().right < rect('.t-drawer__close-btn').left) &&
        rect('.product-photo').bottom <= rect('[data-group="sales"]').top &&
        rect('[data-group="sales"] table').top < innerHeight;
    }));
  };
  const select = async name => choices.filter({ hasText: name }).click();
  const zoom = async (sku, title) => {
    assert.equal(await picture.getAttribute('aria-label'), '查看' + title);
    assert.ok(await picture.locator('img').evaluate((img, id) => img.naturalWidth > 0 &&
      img.src === document.querySelector('[data-spec="' + id + '"]').closest('tr').querySelector('.thumb img').src, sku));
    await picture.click();
    await preview.locator('img').waitFor();
    await settle();
    assert.ok(await preview.locator('img').evaluate(img => img.naturalWidth > 0 && img.src === document.querySelector('.product-photo img').src));
    await page.keyboard.press('Escape');
    await preview.waitFor({ state: 'hidden' });
    assert.ok(await content.isVisible());
  };

  await page.goto(url('adaptive.html').href);
  console.log('Chromium', browser.version(), viewport);
  await check('751081', 10, 4, '520 × 320 × 120 mm');
  assert.equal(await choices.count(), 5);
  assert.equal(await sales.locator('tr').count(), 5);
  await page.screenshot({ path: file('07-adaptive.png'), animations: 'disabled' });
  await zoom('751081', '商品首图');
  await select('餐桌');
  await check('861205', 4, 6, '黑色交叉');
  assert.ok(!/香槟金|单盆|盆体位置/.test(await content.innerText()));
  await zoom('861205', '规格图片');
  await select('中岛台');
  await check('432913', 4, 16, '转角对纹');
  assert.equal(await basic.getByText('0', { exact: true }).count(), 1);
  await select('浴室柜');
  await check('580172', 10, 14, '双列四抽');
  assert.equal(await basic.getByText('未填写', { exact: true }).count(), 1);
  assert.equal(await basic.locator('.field-value').filter({ hasText: '墙排管线' }).locator('..').getAttribute('colspan'), '3');
  assert.equal(await sales.locator('.field-value').filter({ hasText: '后侧按' }).locator('..').getAttribute('colspan'), '3');
  await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
  assert.ok(await body.evaluate(el => el.scrollTop > 0 && el.querySelector('.product-story').getBoundingClientRect().bottom <= innerHeight));
  await select('茶几');
  await check('283405', 2, 3, 'Ø 800 mm');
  assert.equal(await sales.locator('tr').count(), 1);
  assert.ok(await body.evaluate(el => el.scrollHeight === el.clientHeight));
  await capture('short');
  console.log('五分类的字段数量、长值跨列、零值与未填、两种图片来源、放大及滚动复位均正常');
  await select('浴室柜');
  await page.setViewportSize({ ...viewport, height: 1200 });
  await check('580172', 10, 14, '检修空间');
  assert.ok(await body.evaluate(el => el.scrollHeight === el.clientHeight));
  await capture('long');
  for (const width of [560, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await check('580172', 10, 14, '检修空间');
    assert.equal(await sales.locator('tr').first().locator('td').count(), width === 560 ? 2 : 1);
    assert.ok(await content.locator('.detail-ids > span').evaluateAll(nodes => nodes.every(n => n.offsetHeight < 30)));
  }
  await page.setViewportSize(viewport);
  await page.keyboard.press('Escape');
  await content.waitFor({ state: 'detached' });
  await settle();
  await page.locator('.toggle-screen').click();
  await page.locator('[aria-label="查看商品详情 861207"]').click();
  await check('861207', 4, 6, '香槟金 U 形');
  assert.ok(!/黑色交叉|台下盆/.test(await content.innerText()));
  await drawer.getByRole('button', { name: '复制规格 ID 861207' }).click();
  await page.waitForFunction(() => window.copiedId === '861207');
  await page.keyboard.press('Escape');
  await content.waitFor({ state: 'detached' });
  assert.ok(await page.locator('.sheet-board.expanded').isVisible());
  await page.goto(url('adaptive.html?page#432913').href);
  await check('432913', 4, 16, '台面开孔数量');
  assert.equal(await choices.count(), 0);
  assert.deepEqual([...errors], []);
  console.log('窄屏、全屏换行查看当前规格、复制及独立入口通过，无脚本与外部请求错误');
} finally {
  await browser.close();
}
