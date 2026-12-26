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
  const summaries = {
    '283405': [['尺寸', 'Ø 800 mm']],
    '861205': [['款式', '黑色交叉'], ['尺寸', '1600 × 800 mm']],
    '861207': [['款式', '香槟金 U 形'], ['尺寸', '1800 × 900 mm']],
    '751081': [['盆型', '单盆'], ['台面尺寸', '1200 × 550 mm'], ['盆体位置', '居中']],
    '432913': [['边角处理', '圆角'], ['台面尺寸', '2200 × 900 mm']],
    '580172': [['盆型', '双盆'], ['柜体尺寸', '2000 × 600 mm'], ['柜体颜色', '烟熏橡木色']],
  };
  const tableFields = ['桌面高度', '边型'];
  const remainingSales = {
    '283405': ['款式'],
    '861205': tableFields,
    '861207': tableFields,
    '751081': ['盆内尺寸', '台面厚度', '挡水边高度', '龙头孔位', '下水孔径', '溢水孔', '侧边见光面'],
    '432913': ['完成高度', '延伸方向'],
    '580172': ['安装方式', '盆位', '台下盆开孔尺寸', '龙头预留孔位', '抽屉布局', '墙面收口及下水管避让方式', '选配件'],
  };
  const check = async (sku, basicCount, sample) => {
    const salesCount = remainingSales[sku].length;
    await content.getByText('规格ID ' + sku, { exact: true }).waitFor();
    await settle();
    const current = await content.innerText();
    assert.ok(['商品ID', '基础信息', '销售信息', '图文描述', '宝贝详情', sample].every(t => current.includes(t)));
    assert.ok(!/规格属性|商品属性|级门店|拿货价|指导价|库存|成本价|销售规格与价格/.test(current));
    assert.deepEqual(await content.locator('.t-descriptions__header').allTextContents(),
      ['基础信息' + basicCount + ' 项', '销售信息' + salesCount + ' 项', '图文描述']);
    const summary = content.locator('.spec-summary');
    assert.equal(await summary.getByText('规格', { exact: true }).count(), 1);
    assert.deepEqual(await summary.locator('.spec-pair').evaluateAll(pairs =>
      pairs.map(pair => Array.from(pair.children, el => el.textContent.trim()))), summaries[sku]);
    assert.deepEqual((await basic.locator('.field-label').allTextContents()).slice(0, 2), ['商品分类', '供应商']);
    assert.deepEqual(await sales.locator('.field-label').allTextContents(), remainingSales[sku]);
    assert.equal(await sales.locator('.field-value').count(), salesCount);
    assert.equal(await basic.locator('.field-label').count(), basicCount);
    assert.ok(await body.evaluate(node => node.scrollWidth <= node.clientWidth && node.scrollTop === 0));
    assert.ok(await content.locator('td').evaluateAll(cells => cells.every(el => el.scrollWidth <= el.clientWidth + 1)));
    assert.ok(await drawer.evaluate(el => {
      const rect = s => el.querySelector(s).getBoundingClientRect();
      const options = el.querySelector('.detail-review .t-radio-group');
      return (!options || options.getBoundingClientRect().right < rect('.t-drawer__close-btn').left) &&
        (innerWidth <= 720 || rect('.product-photo').right <= rect('.spec-summary').left) &&
        Math.max(rect('.product-photo').bottom, rect('.spec-summary').bottom) <= rect('[data-group="basic"]').top &&
        rect('[data-group="basic"] table').top < innerHeight &&
        rect('[data-group="basic"]').bottom <= rect('[data-group="sales"]').top &&
        rect('[data-group="sales"]').bottom <= rect('.product-story').top;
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
  await check('751081', 6, '520 × 320 × 120 mm');
  assert.equal(await choices.count(), 5);
  assert.equal(await sales.locator('tr').count(), 4);
  await page.screenshot({ path: file('07-adaptive.png'), animations: 'disabled' });
  await zoom('751081', '商品首图');
  await select('餐桌');
  await check('861205', 8, '黑色交叉');
  await capture('medium');
  assert.ok(!/香槟金|单盆|盆体位置/.test(await content.innerText()));
  await zoom('861205', '规格图片');
  await select('中岛台');
  await check('432913', 18, '转角对纹');
  assert.equal(await basic.getByText('0', { exact: true }).count(), 1);
  await select('浴室柜');
  await check('580172', 16, '双列四抽');
  assert.equal(await basic.getByText('未填写', { exact: true }).count(), 1);
  assert.equal(await basic.locator('.field-value').filter({ hasText: '墙排管线' }).locator('..').getAttribute('colspan'), '3');
  assert.equal(await sales.locator('.field-value').filter({ hasText: '后侧按' }).locator('..').getAttribute('colspan'), '3');
  await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
  assert.ok(await body.evaluate(el => el.scrollTop > 0 && el.querySelector('.product-story').getBoundingClientRect().bottom <= innerHeight));
  await select('茶几');
  await check('283405', 5, 'Ø 800 mm');
  assert.equal(await sales.locator('tr').count(), 1);
  assert.ok(await body.evaluate(el => el.scrollHeight === el.clientHeight));
  await capture('short');
  console.log('五分类的 1 至 3 个规格维度、基础信息顺序、销售信息去重及剩余字段顺序和数量、长值跨列、零值与未填、两种图片来源、放大及滚动复位均正常');
  await select('浴室柜');
  await page.setViewportSize({ ...viewport, height: 1260 });
  await check('580172', 16, '检修空间');
  assert.ok(await body.evaluate(el => el.scrollHeight === el.clientHeight));
  await capture('long');
  for (const width of [560, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await check('580172', 16, '检修空间');
    assert.equal(await sales.locator('tr').first().locator('td').count(), width === 560 ? 2 : 1);
    assert.ok(await content.locator('.detail-ids > span').evaluateAll(nodes => nodes.every(n => n.offsetHeight < 30)));
  }
  await page.setViewportSize(viewport);
  await page.keyboard.press('Escape');
  await content.waitFor({ state: 'detached' });
  await settle();
  await page.locator('.toggle-screen').click();
  await page.locator('[aria-label="查看商品详情 861207"]').click();
  await check('861207', 8, '香槟金 U 形');
  assert.ok(!/黑色交叉|台下盆/.test(await content.innerText()));
  await drawer.getByRole('button', { name: '复制规格 ID 861207' }).click();
  await page.waitForFunction(() => window.copiedId === '861207');
  await page.keyboard.press('Escape');
  await content.waitFor({ state: 'detached' });
  assert.ok(await page.locator('.sheet-board.expanded').isVisible());
  await page.goto(url('adaptive.html?page#432913').href);
  await check('432913', 18, '台面开孔数量');
  assert.equal(await choices.count(), 0);
  const sheet = page.locator('.sheet-board[data-look="07"]');
  const openRow = async (sku, basicCount, sample) => {
    await sheet.locator('[aria-label="查看商品详情 ' + sku + '"]').click();
    await check(sku, basicCount, sample);
    assert.equal(await content.locator('[data-detail="adaptive"]').count(), 1);
    assert.equal(await drawer.locator('.detail-review').count(), 0);
    assert.equal((await panel.boundingBox()).width, 872);
  };
  const closeRow = async () => {
    await page.keyboard.press('Escape');
    await content.waitFor({ state: 'detached' });
    await settle();
  };
  await page.goto(url('07.html').href);
  await sheet.locator('[data-spec]').first().waitFor();
  assert.equal(await drawer.count(), 0);
  assert.equal(await sheet.locator('[data-spec]').count(), 10);
  await openRow('861205', 8, '黑色交叉');
  await page.screenshot({ path: file('07-with-detail.png'), animations: 'disabled' });
  await zoom('861205', '规格图片');
  await drawer.locator('.t-drawer__close-btn').click();
  await content.waitFor({ state: 'detached' });
  await settle();

  const grid = sheet.locator('.grid-box .t-table__content');
  const position = () => grid.evaluate(el => [el.scrollLeft, el.scrollTop]);
  await grid.evaluate(el => el.scrollTo(el.scrollWidth, el.scrollHeight));
  await settle();
  const original = await position();
  assert.ok(original.every(value => value > 0));
  await openRow('432913', 18, '转角对纹');
  await closeRow();
  assert.deepEqual(await position(), original);

  const search = sheet.locator('.sheet-search input');
  await search.fill('100075');
  await sheet.locator('.t-radio-button').last().click();
  const ids = () => sheet.locator('[data-spec]').evaluateAll(nodes => nodes.map(node => node.dataset.spec));
  assert.deepEqual(await ids(), ['751081', '751074']);
  const amount = sheet.locator('[data-row="0"][data-field="2"]');
  await amount.click();
  await page.keyboard.type('1593');
  await page.keyboard.press('Tab');
  await sheet.locator('.toggle-screen').click();
  await sheet.locator('.sheet-layout').waitFor();
  await openRow('751081', 6, '520 × 320 × 120 mm');
  await zoom('751081', '商品首图');
  await closeRow();
  assert.ok(await page.locator('.sheet-board.expanded').isVisible());
  assert.equal(await search.inputValue(), '100075');
  assert.deepEqual(await ids(), ['751081', '751074']);
  assert.equal(await amount.innerText(), '1,593.00');
  assert.equal(await sheet.locator('.unsaved').innerText(), '1 个规格未保存');
  await page.keyboard.press('Escape');
  await page.locator('.sheet-board:not(.expanded)').waitFor();
  assert.equal(await amount.innerText(), '1,593.00');

  await page.goto(url('looks.html#07').href);
  await openRow('861207', 8, '香槟金 U 形');
  await closeRow();
  console.log('07 独立页和对比页均使用选定详情，原滚动位置、搜索、缺价筛选、全屏与未保存价格保留');
  assert.deepEqual([...errors], []);
  console.log('窄屏、全屏换行查看当前规格、复制及独立入口通过，无脚本与外部请求错误');
} finally {
  await browser.close();
}
