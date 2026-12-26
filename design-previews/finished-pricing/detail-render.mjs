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
  const shots = {};
  const check = async (id, sku, labels, origin) => {
    await content.locator('[data-detail="' + id + '"]').waitFor();
    await settle();
    const body = await content.innerText();
    assert.ok(['商品ID', '规格属性', '基础信息', '商品分类', '供应商', '云石家居', '商品属性', '材质',
      '表面工艺', '板材厚度', '图文描述', '宝贝详情', ...labels].every(label => body.includes(label)), id + ' 缺少详情字段');
    assert.ok(!/级门店|拿货价|指导价|库存|成本价|销售规格与价格|销售信息/.test(body));
    const table = content.locator('.spec-attributes table');
    assert.equal(await table.count(), 1);
    const spec = await table.locator('td').allInnerTexts();
    assert.deepEqual(spec.map(t => t.trim()).sort(), ['款式', '尺寸', ...labels.slice(-2)].sort());
    const thumb = page.locator('[data-spec="' + sku + '"]').locator('xpath=ancestor::tr').locator('.thumb');
    assert.equal(await thumb.getAttribute('data-source'), origin);
    assert.equal(await picture.getAttribute('aria-label'), origin === 'spec' ? '查看规格图片' : '查看商品首图');
    assert.ok(await picture.locator('img').evaluate((img, id) =>
      img.naturalWidth > 0 && img.src === document.querySelector('[data-spec="' + id + '"]').closest('tr').querySelector('.thumb img').src, sku));
    assert.ok(await drawer.evaluate(el => {
      const box = el.querySelector('.t-drawer__content-wrapper').getBoundingClientRect();
      const body = el.querySelector('.t-drawer__body');
      const spec = el.querySelector('.spec-attributes').getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth + 1 && body.scrollWidth === body.clientWidth && spec.bottom <= innerHeight;
    }), id + ' 规格需在首屏且无水平溢出');
  };
  const close = async () => {
    await page.keyboard.press('Escape');
    await content.waitFor({ state: 'detached' });
    await settle();
  };
  const show = async sku => {
    await page.locator('[aria-label="查看商品详情 ' + sku + '"]').click();
    await content.waitFor();
    await settle();
  };
  const zoom = async () => {
    await picture.click();
    await preview.locator('img').waitFor();
    await settle();
    assert.ok(await preview.locator('img').evaluate(img => img.naturalWidth > 0 && img.src === document.querySelector('.product-photo img').src));
    await page.keyboard.press('Escape');
    await preview.waitFor({ state: 'hidden' });
    assert.ok(await content.isVisible(), '关闭大图应回到详情');
  };
  const initial = ['意式轻奢大理石餐桌', '100086', '白金纹大理石', '镜面抛光', '20 mm', '香槟金 U 形', '1800 × 900 mm'];
  const views = [...'ABCDE'];
  console.log(browser.version(), viewport);
  for (const id of views) {
    await page.goto('about:blank');
    await page.goto(url('details.html?page#' + id).href);
    await check(id, '861207', initial, 'spec');
    assert.equal(await choices.count(), 0);
    assert.ok(await drawer.locator('.t-drawer__body').evaluate(el => el.scrollHeight === el.clientHeight), id + ' 样例内容应完整显示');
    await page.screenshot({ path: file('07-detail-' + id + '.png'), animations: 'disabled' });
    const capture = await drawer.locator('.t-drawer__content-wrapper').screenshot({ animations: 'disabled' });
    shots[id] = { src: 'data:image/png;base64,' + capture.toString('base64') };
  }
  console.log('五版主图和当前规格均在首屏，完整属性、图文描述以及无价格库存检查通过');
  await page.goto(url('details.html').href);
  await choices.first().waitFor();
  assert.equal(await choices.count(), 5);
  const switchTo = async id => {
    const choice = choices.nth(views.indexOf(id));
    await choice.click();
    await content.locator('[data-detail="' + id + '"]').waitFor();
    await settle();
    assert.ok(await choice.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    }));
    shots[id].name = await choice.getAttribute('title');
  };
  await close();
  await show('861205');
  for (const id of views) {
    await switchTo(id);
    await check(id, '861205', ['意式轻奢大理石餐桌', '黑色交叉', '1600 × 800 mm'], 'spec');
    assert.ok(await picture.locator('img').evaluate(img => img.src !== document.querySelector('.thumb img').src));
    if (id === 'C') await zoom();
  }
  await drawer.getByRole('button', { name: '复制商品 ID 100086' }).click();
  await page.waitForFunction(() => window.copiedId === '100086');
  await close();
  await show('751081');
  for (const id of views) {
    await switchTo(id);
    await check(id, '751081', ['米色洞石一体盆', '米色洞石', '18 mm', '单盆', '1200 × 550 mm'], 'product');
    if (id === 'B') await zoom();
  }
  await drawer.locator('.t-drawer__close-btn').click();
  await content.waitFor({ state: 'detached' });
  await settle();
  console.log('五版切换不串规格，规格图优先和商品首图回退、放大、复制及关闭正常');
  await page.setViewportSize({ width: 1120, height: 776 });
  await page.locator('.toggle-screen').click();
  await show('861207');
  for (const id of views) {
    await switchTo(id);
    await check(id, '861207', initial, 'spec');
  }
  await close();
  assert.ok(await page.locator('.sheet-board.expanded').isVisible());
  await page.keyboard.press('Escape');
  await page.locator('.sheet-board:not(.expanded)').waitFor();
  await page.goto(url('details.html?page#A').href);
  await content.waitFor();
  await close();
  await show('861205');
  await check('A', '861205', ['黑色交叉', '1600 × 800 mm'], 'spec');
  await close();
  assert.deepEqual([...errors], []);
  console.log('窄屏、全屏和 A 至 E 原稿入口正常');

  // Arrange the unmodified drawer captures on one review sheet at a uniform scale.
  await page.setViewportSize({ width: 1420, height: 1280 });
  await page.evaluate(async images => {
    const sheet = document.createElement('main');
    sheet.id = 'review-sheet';
    document.body.replaceChildren(sheet);
    for (const line of ['AD', 'BCE']) {
      const row = document.createElement('div');
      for (const id of line) {
        const { name, src } = images[id];
        const section = document.createElement('section');
        const label = document.createElement('h2');
        label.textContent = id + '  ' + name;
        const img = new Image();
        img.src = src;
        section.append(label, img);
        row.append(section);
        await img.decode();
      }
      sheet.append(row);
    }
  }, shots);
  await page.addStyleTag({ content: `
    #review-sheet { background: var(--td-bg-color-page); display: grid; gap: var(--td-size-8); padding: var(--td-size-8); }
    #review-sheet > div { display: flex; justify-content: center; gap: var(--td-size-8); }
    #review-sheet h2 { font: var(--td-font-title-extraLarge); color: var(--td-text-color-primary); margin: 0 0 var(--td-size-5); white-space: pre; }
    #review-sheet img { display: block; height: 506px; width: auto; }
  ` });
  await page.locator('#review-sheet').screenshot({ path: file('07-details.png') });
} finally {
  await browser.close();
}
