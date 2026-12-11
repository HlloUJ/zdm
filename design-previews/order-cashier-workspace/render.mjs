import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const review = join(dirname(fileURLToPath(import.meta.url)), 'review');
const html = pathToFileURL(join(review, 'preview.html')).href;
const desktop = { width: 1440, height: 900 };
const compact = { width: 1225, height: 860 };
const wide = { width: 1745, height: 860 };
const cramped = { width: 820, height: 440 };
const deviceScaleFactor = 1.5;
const checkOnly = process.argv.includes('--check-only');
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: desktop, deviceScaleFactor, locale: 'zh-CN', reducedMotion: 'reduce', offline: true,
});
const page = await context.newPage();
page.setDefaultTimeout(6500);

const errors = [];
const requests = [];
page.on('pageerror', (error) => errors.push(error.stack || error.message));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('request', (request) => { if (/^https?:/.test(request.url())) requests.push(request.url()); });

const total = page.locator('.order-panel [data-order-total]');
const orders = page.locator('[data-order-spec]');
const groups = page.locator('.catalog-result');
const pairingResults = page.locator('#catalog-pairing-results');
const sku = (id) => page.locator('[data-order-spec="' + id + '"]');
const card = (id) => page.locator('[data-product="' + id + '"]');
const resultProduct = (id) => groups.and(card(id)).getByRole('button');
const specCard = (id) => page.locator('[data-catalog-spec="' + id + '"]');
const button = (name) => page.getByRole('button', { name, exact: true });
const type = (name) => page.locator('.catalog-query__tabs').getByText(name, { exact: true }).click();
const dropZone = page.locator('.ds-catalog-pane .ds-catalog-scroll');
const selectedZone = page.locator('.ds-members-pane > .ds-drop-surface');
const searchInput = page.getByPlaceholder('请输入商品名称/ID');

async function visit(viewport, suffix) {
  await page.setViewportSize(viewport);
  const url = html + suffix;
  if (page.url() === url) await page.reload();
  else await page.goto(url);
  await page.locator('.cashier[data-plan="01"]').waitFor();
}
async function expectTotal(amount) {
  await total.getByText(amount, { exact: true }).waitFor();
}
async function capture(file) {
  if (checkOnly) return;
  await page.mouse.move(1, 1);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (image) => image.decode()));
  });
  await page.screenshot({ path: join(review, file), animations: 'disabled' });
}
async function selectSpec(name) {
  const radio = page.getByRole('radio', { name, exact: true });
  await page.locator('#inline-picker label').filter({ has: radio }).click();
}
async function layout() {
  return page.evaluate(() => {
    const el = (selector) => document.querySelector(selector);
    const box = (selector) => el(selector).getBoundingClientRect();
    const query = el('.catalog-browse-row');
    const tracks = getComputedStyle(el('.ds-workspace')).gridTemplateColumns.split(' ').map(parseFloat);
    const catalog = el('.ds-catalog-scroll');
    const chosen = el('.ds-members');
    return {
      searchAboveBrowse: box('.catalog-search-row').bottom <= box('.catalog-browse-row').top,
      queryOverflowMode: getComputedStyle(query).overflowX,
      catalogOverflow: catalog.scrollHeight - catalog.clientHeight,
      orderOverflow: chosen.scrollHeight - chosen.clientHeight,
      viewportScrollWidth: document.documentElement.scrollWidth,
      split: tracks[0] / (tracks[0] + tracks[1]),
      paneTopOffset: Math.abs(box('.ds-catalog-pane').top - box('.order-panel').top),
      footerBottom: box('.cashier-order-footer').bottom,
    };
  });
}

try {
  await visit(desktop, '?capture#01');
  await expectTotal('¥2,820.00');
  assert.equal(await searchInput.inputValue(), '云白岩板');
  assert.equal(await orders.count(), 3);
  assert.equal(await groups.count(), 2);
  assert.equal(await page.getByRole('heading', { name: '待选商品', exact: true }).count(), 0);
  assert.equal(await page.getByText('浏览补选', { exact: true }).count(), 0);
  assert.equal(await button('重置').count(), 0);
  assert.equal(await page.getByPlaceholder('请选择门店分类').count(), 0);
  const queryButtonClasses = await button('查询').getAttribute('class');
  assert.match(queryButtonClasses, /t-button--theme-default/);
  assert.match(queryButtonClasses, /t-button--variant-base/);
  await card('812003').getByText('812003 · 餐桌', { exact: true }).waitFor();
  assert.equal(await page.locator('.cashier-product-card').count(), 0);
  assert.equal(await page.locator('#inline-picker').count(), 0);
  assert.equal(await page.locator('[data-product][draggable="true"]').count(), 0);
  assert.equal(await specCard('812003-02').getAttribute('draggable'), 'true');
  assert.equal(await specCard('812003-04').count(), 0);
  await specCard('812003-02').getByText('¥2,180.00', { exact: true }).waitFor();
  await specCard('812003-01').getByText('已选', { exact: true }).waitFor();
  assert.equal(await specCard('812003-01').getAttribute('draggable'), 'false');
  const specBackground = (id) => specCard(id).evaluate((element) => getComputedStyle(element).backgroundColor);
  assert.notEqual(await specBackground('812003-01'), await specBackground('812003-02'));
  const mainCards = card('812003').locator('.spec-card');
  const mainCardPositions = await mainCards.evaluateAll((cards) =>
    cards.map((element) => element.getBoundingClientRect().top));
  assert.equal(mainCardPositions.length, 3);
  assert.equal(new Set(mainCardPositions).size, 1);
  assert.equal(await mainCards.getByText(/库存|单价/).count(), 0);
  assert.equal(await specCard('812003-02').locator('.cashier-specs__amount').evaluate((element) => getComputedStyle(element).fontWeight), '400');
  const geometry = await card('812041').evaluate((product) => {
    const picture = product.querySelector('.catalog-result__picture').getBoundingClientRect();
    const grid = product.querySelector('.cashier-specs--compact');
    const cards = Array.from(grid.children, (element) => element.getBoundingClientRect());
    return {
      width: picture.width,
      height: picture.height,
      imageBottom: picture.bottom,
      thirdRowBottom: cards[11].bottom,
      gridBottom: grid.getBoundingClientRect().bottom,
      firstRowCount: cards.filter((rect) => rect.top === cards[0].top).length,
      canScroll: grid.scrollHeight > grid.clientHeight,
    };
  });
  assert.ok(Math.abs(geometry.width - geometry.height) < 1);
  assert.equal(geometry.firstRowCount, 4);
  assert.ok(Math.abs(geometry.imageBottom - geometry.thirdRowBottom) < 1);
  assert.ok(Math.abs(geometry.imageBottom - geometry.gridBottom) < 1);
  assert.equal(geometry.canScroll, true);
  assert.equal(await page.locator('.order-panel table').count(), 0);
  assert.equal(await page.locator('.order-panel').getByText('搭配商品', { exact: true }).count(), 0);
  assert.equal(await pairingResults.count(), 0);
  assert.equal(await page.getByRole('radio', { name: '套装', exact: true }).count(), 0);
  assert.equal(await page.locator('.catalog-query__tabs input').count(), 4);
  assert.equal(await page.locator('.cashier-order-footer [data-order-total]').count(), 1);
  assert.equal(await orders.first().evaluate((row) => getComputedStyle(row).borderBottomStyle), 'dashed');
  await sku('812019-01').locator('.cashier-order-line__unit').getByText('¥360.00', { exact: true }).waitFor();
  await sku('812019-01').locator('[data-line-total]').getByText('¥720.00', { exact: true }).waitFor();
  const sizes = await orders.evaluateAll((rows) => rows.map((row) => ({
    image: row.querySelector('.bo-thumb').getBoundingClientRect().height,
    description: row.querySelector('.cashier-order-line__description').getBoundingClientRect().height,
  })));
  assert.ok(sizes.every(({ image, description }) => Math.abs(image - description) < 1));
  await capture('01-search-results.png');

  await resultProduct('812003').click();
  await pairingResults.getByRole('heading', { name: '搭配商品', exact: true }).waitFor();
  assert.equal(await resultProduct('812003').getAttribute('aria-pressed'), 'true');
  assert.equal(await pairingResults.evaluate((panel) => panel.previousElementSibling.dataset.product), '812003');
  const pairingItems = pairingResults.locator('.catalog-pairing-product');
  const pairingPositions = await pairingItems.evaluateAll((items) =>
    items.map((element) => element.getBoundingClientRect().top));
  assert.equal(pairingPositions.length, 2);
  assert.equal(new Set(pairingPositions).size, 1);
  assert.ok(await pairingItems.evaluateAll((items) =>
    items.every((item) => getComputedStyle(item).borderStyle === 'none')));
  assert.equal(await groups.count(), 2);
  assert.equal(await specCard('720042-01').getAttribute('draggable'), 'true');
  await specCard('720042-01').getByText('¥28.00', { exact: true }).waitFor();
  assert.equal(await pairingItems.getByText(/库存|单价/).count(), 0);
  assert.ok(await specCard('720042-01').evaluate((spec) => {
    const amount = getComputedStyle(spec.querySelector('.cashier-specs__amount'));
    const name = getComputedStyle(spec.querySelector('.cashier-specs__name'));
    const secondary = getComputedStyle(spec.closest('.catalog-pairing-product').querySelector('.bo-meta'));
    return amount.fontSize === secondary.fontSize && amount.color === secondary.color
      && parseFloat(amount.fontSize) < parseFloat(name.fontSize) && amount.fontWeight === '400';
  }));
  await expectTotal('¥2,820.00');
  await capture('01-pairing.png');
  await resultProduct('812041').click();
  await pairingResults.waitFor({ state: 'hidden' });
  assert.equal(await searchInput.inputValue(), '云白岩板');
  assert.equal(await groups.count(), 2);

  await specCard('812003-02').dragTo(selectedZone);
  await expectTotal('¥5,000.00');
  assert.equal(await orders.count(), 4);
  assert.equal(await specCard('812003-02').getAttribute('draggable'), 'false');
  const addedQuantity = sku('812003-02').locator('input');
  await sku('812003-02').locator('.cashier-order-line__quantity').getByRole('button').last().click();
  await expectTotal('¥7,180.00');
  await addedQuantity.dragTo(dropZone);
  await expectTotal('¥7,180.00');
  await addedQuantity.fill('6');
  await addedQuantity.press('Tab');
  await expectTotal('¥15,900.00');
  assert.equal(await specCard('812003-02').getAttribute('draggable'), 'false');
  await addedQuantity.fill('2');
  await addedQuantity.press('Tab');
  await expectTotal('¥7,180.00');
  await sku('812003-02').locator('[data-line-total]').getByText('¥4,360.00', { exact: true }).waitFor();
  await button('核对订单').click();
  await page.getByRole('dialog').getByText('¥7,180.00', { exact: true }).waitFor();
  await button('返回收银台').click();

  await sku('812003-02').locator('.ds-pull').dragTo(page.locator('.cashier-order-summary'));
  await expectTotal('¥7,180.00');
  assert.equal(await page.locator('.ds-drop-active').count(), 0);
  await sku('812003-02').locator('[data-line-total]').dragTo(dropZone);
  await expectTotal('¥2,820.00');
  assert.equal(await sku('812003-02').count(), 0);
  assert.equal(await specCard('812003-02').getAttribute('draggable'), 'true');
  assert.equal(await sku('812003-01').count(), 1);
  await specCard('812003-02').press('Enter');
  await expectTotal('¥5,000.00');
  await sku('812003-02').press('Delete');
  await expectTotal('¥2,820.00');

  await type('成品');
  assert.equal(await searchInput.inputValue(), '');
  assert.equal(await groups.count(), 0);
  assert.equal(await page.locator('.cashier-product-card').count(), 3);
  await card('812003').locator('img').dragTo(selectedZone);
  await expectTotal('¥2,820.00');
  await button('云白岩板餐桌').click();
  await page.getByRole('heading', { name: '选择规格', exact: true }).waitFor();
  assert.ok(await specCard('812003-01').getByRole('radio').isDisabled());
  assert.equal(await specCard('812003-04').getAttribute('draggable'), 'false');
  await selectSpec('1.6 m / 云白');
  await capture('01-card-expand.png');
  await button('加入已选商品').click();
  await expectTotal('¥5,000.00');
  await page.locator('#inline-picker').waitFor({ state: 'hidden' });
  console.log('搜索结果可直接拖入，订单核对、拖回移除和页签补选通过');

  await visit(compact, '?capture#01');
  const narrow = await layout();
  assert.equal(narrow.viewportScrollWidth, compact.width);
  assert.equal(narrow.searchAboveBrowse, true);
  assert.ok(Math.abs(narrow.split - 0.6) < 0.005);
  assert.equal(narrow.paneTopOffset, 0);
  assert.ok(narrow.footerBottom <= compact.height);
  await resultProduct('812003').click();
  await pairingResults.waitFor();
  assert.ok(await card('812003').locator('.cashier-specs__name').evaluateAll((names) =>
    names.every((name) => name.scrollWidth <= name.clientWidth + 1)));
  await capture('01-compact.png');

  await visit(cramped, '#01');
  const extreme = await layout();
  assert.equal(extreme.viewportScrollWidth, cramped.width);
  assert.ok(extreme.searchAboveBrowse && extreme.queryOverflowMode === 'auto');
  assert.ok(extreme.catalogOverflow > 0 && extreme.orderOverflow > 0);
  assert.ok(Math.abs(extreme.split - 0.6) < 0.005);
  assert.equal(extreme.paneTopOffset, 0);
  assert.ok(extreme.footerBottom <= cramped.height);
  assert.equal(await page.locator('.ds-members .ds-grip:visible').count(), 0);
  assert.equal(await page.locator('.cashier-order-line[draggable="true"]').count(), 3);
  await resultProduct('812003').click();
  await pairingResults.waitFor();
  assert.ok(await pairingResults.evaluate((panel) => panel.scrollWidth <= panel.clientWidth + 1));
  assert.ok((await layout()).footerBottom <= cramped.height);
  console.log('搜索区与浏览页签分层，窄屏保持分栏和局部滚动');

  await visit(wide, '?capture&empty#01');
  await expectTotal('-');
  assert.equal(await searchInput.evaluate((element) => document.activeElement === element), true);
  await page.locator('.cashier-query-suggestions').waitFor({ state: 'hidden' });
  assert.equal(await groups.count(), 0);
  assert.equal(await page.locator('.order-panel').getByRole('button', { name: '搭配商品', exact: true }).count(), 0);
  await page.getByText('搜索后可直接拖入规格', { exact: true }).waitFor();
  await page.locator('.ds-empty-drop').getByText('将规格卡片拖到这里', { exact: true }).waitFor();
  assert.equal(await button('核对订单').isDisabled(), true);
  await capture('01-empty.png');

  await visit(wide, '#01');
  await button('从空单体验').click();
  await expectTotal('-');
  await searchInput.fill('810032');
  await searchInput.press('Enter');
  await specCard('810032-01').waitFor();
  assert.equal(await groups.count(), 1);
  await specCard('810032-01').dragTo(selectedZone);
  await expectTotal('¥32.00');
  await specCard('810032-01').dragTo(selectedZone);
  await specCard('810032-01').dispatchEvent('keydown', { key: 'Enter', bubbles: true });
  await expectTotal('¥32.00');
  assert.equal(await sku('810032-01').locator('input').inputValue(), '1');
  await sku('810032-01').locator('.cashier-order-line__quantity').getByRole('button').last().click();
  await expectTotal('¥64.00');
  assert.equal(await orders.count(), 1);

  await type('服务');
  assert.equal(await card('630021').count(), 0);
  assert.equal(await page.locator('.cashier-product-card').count(), 2);
  await searchInput.fill('812003');
  await searchInput.press('Enter');
  await pairingResults.waitFor();
  assert.equal(await groups.count(), 1);
  assert.equal(await resultProduct('812003').getAttribute('aria-pressed'), 'true');
  assert.equal(await sku('812003-01').count(), 0);
  assert.equal(await orders.count(), 1);
  await expectTotal('¥64.00');
  await specCard('720042-01').dragTo(selectedZone);
  await expectTotal('¥92.00');
  assert.equal(await sku('720042-01').count(), 1);
  assert.equal(await pairingResults.locator('[data-product="720042"]').count(), 0);

  await searchInput.fill('云白岩板');
  await page.locator('.cashier-query-suggestions').getByText('812003', { exact: true }).click();
  assert.equal(await searchInput.inputValue(), '云白岩板餐桌');
  await pairingResults.locator('[data-product="630012"]').waitFor();
  assert.equal(await resultProduct('812003').getAttribute('aria-pressed'), 'true');
  await specCard('812003-03').press('Enter');
  await expectTotal('¥2,282.00');
  await pairingResults.locator('[data-product="630012"]').waitFor();
  await specCard('630012-01').dragTo(selectedZone);
  await expectTotal('¥2,362.00');
  await pairingResults.waitFor({ state: 'hidden' });
  assert.equal(await searchInput.inputValue(), '云白岩板餐桌');
  assert.equal(await groups.count(), 1);
  await sku('630012-01').locator('.ds-pull').dragTo(dropZone);
  await expectTotal('¥2,282.00');
  await sku('720042-01').locator('.ds-pull').dragTo(dropZone);
  await expectTotal('¥2,254.00');
  await pairingResults.locator('[data-product="720042"]').waitFor();
  console.log('模糊搜索、精确 ID 与搜索联想均可确定主商品，未入单时即可拖入搭配规格');

  await searchInput.fill('黄铜');
  await page.getByText('810032', { exact: true }).click();
  assert.equal(await searchInput.inputValue(), '黄铜拉手');
  await specCard('810032-01').waitFor();
  assert.equal(await groups.count(), 1);
  assert.equal(await pairingResults.count(), 0);
  await expectTotal('¥2,254.00');

  await type('配件');
  assert.equal(await card('720041').count(), 0);
  assert.equal(await card('720045').count(), 0);
  await card('810032').waitFor();
  assert.equal(await page.locator('.cashier-product-card').count(), 3);
  await type('成品');
  assert.equal(await page.locator('.cashier-product-card').count(), 3);
  assert.equal(await page.getByRole('radio', { name: '套装', exact: true }).count(), 0);

  await searchInput.fill('720041');
  await button('查询').click();
  await page.getByText('未找到可售商品', { exact: true }).waitFor();
  assert.equal(await groups.count(), 0);
  await searchInput.hover();
  await page.locator('.catalog-query .t-input__suffix-clear').click();
  assert.equal(await searchInput.inputValue(), '');
  await page.getByText('搜索后可直接拖入规格', { exact: true }).waitFor();
  await expectTotal('¥2,254.00');
  console.log('名称、ID、联想查询和输入框清空通过，同一规格重复拖拽或按 Enter 保持订单原数量');

  await button('恢复示例订单').click();
  await expectTotal('¥2,820.00');
  await button('核对订单').click();
  const orderReview = page.getByRole('dialog', { name: '核对订单', exact: true });
  await orderReview.waitFor();
  await page.keyboard.press('Escape');
  await orderReview.waitFor({ state: 'hidden' });
  await expectTotal('¥2,820.00');

  await searchInput.fill('黄铜');
  const suggestion = page.getByText('810032', { exact: true });
  await suggestion.waitFor();
  await page.keyboard.press('Escape');
  await suggestion.waitFor({ state: 'hidden' });
  await expectTotal('¥2,820.00');

  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Escape');
  await button('打开收银台').click();
  await expectTotal('¥2,820.00');
  await button('退出（或按ESC键）').click();
  await button('打开收银台').click();
  await expectTotal('¥2,820.00');

  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  await writeFile(join(review, 'render.json'), JSON.stringify({
    plan: '01', deviceScaleFactor, chromium: browser.version(), locale: 'zh-CN',
    files: {
      '01-pairing.png': desktop,
      '01-search-results.png': desktop,
      '01-card-expand.png': desktop,
      '01-compact.png': compact,
      '01-empty.png': wide,
    },
    verified: [
      '浏览补选保留全部、成品、配件、服务，已选订单区保持独立',
      '精确商品 ID、搜索联想及点击模糊查询中的商品均可确定主商品，搭配紧邻主商品展示',
      '搭配按示例套装成员关系筛出当前订单尚未加入的商品，可在主商品入单前拖入搭配规格',
      '切换商品更新搭配，主商品规格入单时保留搭配，补齐后保留原搜索结果',
      '主商品和搭配规格显示次级价格，搭配商品用独立底色和留白区分',
      '桌面四规格一行，主图 1:1 展示，三行规格的底边与主图对齐，多余规格局部滚动',
      '淡色查询按钮，名称/ID 与联想查询跨类型，搜索可通过输入框清空，订单已选行以短虚线分隔',
      '已入单的规格标为浅蓝和已选，同一规格重复拖拽或按 Enter 时数量不变，移除后可再次加入',
      '订单缩略图与名称、规格、单价的三行高度一致，整行可拖回，数量控件可独立操作',
      '四类页签切换到卡片补选，保留右侧已选规格、金额、拖回和订单核对',
      '1225 × 860、820 × 440 搭配保留在待选区内，订单总价及核对可见，空态可直接搜索',
      '退出、浮层关闭顺序及离线无网络请求和页面错误',
    ],
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
