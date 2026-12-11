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
const dropZone = page.locator('.ds-catalog-pane .ds-catalog-scroll');
const selectedZone = page.locator('.ds-members-pane > .ds-drop-surface');
const searchInput = page.getByPlaceholder('请输入商品名称/ID/服务', { exact: true });
const suggestions = page.locator('.cashier-query-suggestions');
const manualEntry = page.getByRole('form', { name: '手动添加商品' });
const manualLine = (id) => page.locator('[data-order-line="manual-' + id + '"]');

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
async function layout() {
  return page.evaluate(() => {
    const el = (selector) => document.querySelector(selector);
    const box = (selector) => el(selector).getBoundingClientRect();
    const tracks = getComputedStyle(el('.ds-workspace')).gridTemplateColumns.split(' ').map(parseFloat);
    const catalog = el('.ds-catalog-scroll');
    const chosen = el('.ds-members');
    return {
      searchAboveResults: box('.catalog-query').bottom <= box('.ds-catalog-scroll').top,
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
  assert.equal(await page.locator('[data-product][draggable="true"]').count(), 0);
  assert.equal(await specCard('812003-02').getAttribute('draggable'), 'true');
  assert.equal(await specCard('812003-04').count(), 0);
  await specCard('812003-02').getByText('¥2,180.00', { exact: true }).waitFor();
  await specCard('812003-01').locator('.cashier-specs__status').waitFor();
  assert.equal(await specCard('812003-01').getByText('已选', { exact: true }).count(), 0);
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
    const grid = product.querySelector('.cashier-specs');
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
  assert.equal(await page.locator('.order-panel').getByText('搭配套装', { exact: true }).count(), 0);
  assert.equal(await pairingResults.count(), 0);
  assert.equal(await page.getByRole('radiogroup').count(), 0);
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
  await pairingResults.getByRole('heading', { name: '搭配套装', exact: true }).waitFor();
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
  await specCard('720042-01').dragTo(selectedZone);
  await expectTotal('¥2,848.00');
  assert.equal(await specCard('720042-01').getAttribute('draggable'), 'false');
  assert.equal(await specCard('720042-02').getAttribute('draggable'), 'true');
  await capture('01-pairing.png');
  await sku('720042-01').press('Delete');
  await expectTotal('¥2,820.00');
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

  await resultProduct('812003').locator('img').dragTo(selectedZone);
  await expectTotal('¥2,820.00');
  console.log('搜索规格直接入单、拖回移除、数量与订单核对通过');

  await visit(compact, '?capture#01');
  const narrow = await layout();
  assert.equal(narrow.viewportScrollWidth, compact.width);
  assert.equal(narrow.searchAboveResults, true);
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
  assert.ok(extreme.searchAboveResults);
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
  console.log('查询区位于结果上方，窄屏保持分栏和局部滚动');

  await visit(wide, '?capture&empty#01');
  await expectTotal('-');
  assert.equal(await searchInput.evaluate((element) => document.activeElement === element), true);
  await page.locator('.cashier-query-suggestions').waitFor({ state: 'hidden' });
  assert.equal(await groups.count(), 0);
  assert.equal(await page.locator('.order-panel').getByRole('button', { name: '搭配套装', exact: true }).count(), 0);
  await page.getByText('搜索后可直接将商品规格拖入已选商品', { exact: true }).waitFor();
  await page.locator('.ds-empty-drop').getByText('将规格卡片拖到这里', { exact: true }).waitFor();
  assert.equal(await button('核对订单').isDisabled(), true);
  await capture('01-empty.png');
  await searchInput.fill('2');
  await suggestions.getByText('云白岩板餐桌', { exact: true }).waitFor();
  const suggestionRows = suggestions.locator('.catalog-query-option');
  assert.equal(await suggestionRows.count(), 7);
  assert.equal(await suggestions.getByText('812099', { exact: true }).count(), 0);
  assert.equal(await suggestions.getByText('720041', { exact: true }).count(), 0);
  assert.equal(await suggestions.getByText('720045', { exact: true }).count(), 0);
  assert.equal(await suggestions.getByText('630021', { exact: true }).count(), 0);
  const optionPictures = suggestions.locator('.catalog-query-option__picture');
  assert.equal(await optionPictures.count(), 7);
  assert.equal(await optionPictures.locator('img').count(), 6);
  assert.ok(await optionPictures.evaluateAll((pictures) => pictures.every((picture) => {
    const bounds = picture.getBoundingClientRect();
    const row = picture.closest('li').getBoundingClientRect();
    return bounds.width > 0 && Math.abs(bounds.width - bounds.height) < 1
      && bounds.top >= row.top - 1 && bounds.bottom <= row.bottom + 1;
  })));
  await capture('01-search-suggestions.png');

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
  const accessoryCustomization = sku('810032-01').getByRole('button', { name: '定制', exact: true });
  await accessoryCustomization.click();
  assert.equal(await accessoryCustomization.getAttribute('aria-pressed'), 'true');
  await accessoryCustomization.click();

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
  assert.equal(await specCard('720042-01').getAttribute('draggable'), 'false');
  assert.equal(await specCard('720042-02').getAttribute('draggable'), 'true');
  await specCard('720042-01').dragTo(selectedZone);
  await expectTotal('¥92.00');
  await specCard('720042-02').dragTo(selectedZone);
  await expectTotal('¥140.00');
  assert.equal(await sku('720042-02').count(), 1);
  assert.equal(await specCard('720042-02').getAttribute('draggable'), 'false');

  await searchInput.fill('云白岩板');
  await page.locator('.cashier-query-suggestions').getByText('812003', { exact: true }).click();
  assert.equal(await searchInput.inputValue(), '云白岩板餐桌');
  await pairingResults.locator('[data-product="630012"]').waitFor();
  assert.equal(await resultProduct('812003').getAttribute('aria-pressed'), 'true');
  await specCard('812003-03').press('Enter');
  await expectTotal('¥2,330.00');
  await pairingResults.locator('[data-product="630012"]').waitFor();
  await specCard('630012-01').dragTo(selectedZone);
  await expectTotal('¥2,410.00');
  assert.equal(await specCard('630012-01').getAttribute('draggable'), 'false');
  assert.equal(await searchInput.inputValue(), '云白岩板餐桌');
  assert.equal(await groups.count(), 1);
  await sku('630012-01').locator('.ds-pull').dragTo(dropZone);
  await expectTotal('¥2,330.00');
  await sku('720042-01').locator('.ds-pull').dragTo(dropZone);
  await expectTotal('¥2,302.00');
  assert.equal(await specCard('720042-01').getAttribute('draggable'), 'true');
  assert.equal(await specCard('720042-02').getAttribute('draggable'), 'false');
  await specCard('720042-01').dragTo(selectedZone);
  await expectTotal('¥2,330.00');
  await sku('720042-01').press('Delete');
  await sku('720042-02').press('Delete');
  await expectTotal('¥2,254.00');
  console.log('搭配的两个规格可分别入单、移除和再次添加，同一规格仍只加入一次');

  await searchInput.fill('黄铜');
  await page.getByText('810032', { exact: true }).click();
  assert.equal(await searchInput.inputValue(), '黄铜拉手');
  await specCard('810032-01').waitFor();
  assert.equal(await groups.count(), 1);
  assert.equal(await pairingResults.count(), 0);
  await expectTotal('¥2,254.00');

  await searchInput.fill('同城配送');
  await button('查询').click();
  await specCard('630012-01').waitFor();
  assert.equal(await groups.count(), 1);

  for (const unavailableId of ['812099', '720041', '720045', '630021']) {
    await searchInput.fill(unavailableId);
    await button('查询').click();
    await page.getByText('未找到可售商品', { exact: true }).waitFor();
    assert.equal(await groups.count(), 0);
  }
  await searchInput.hover();
  await page.locator('.catalog-query .t-input__suffix-clear').click();
  assert.equal(await searchInput.inputValue(), '');
  await page.getByText('搜索后可直接将商品规格拖入已选商品', { exact: true }).waitFor();
  await expectTotal('¥2,254.00');
  console.log('本店可售商品与启用服务查询、方形联想缩略图和清空搜索通过');

  await button('恢复示例订单').click();
  await expectTotal('¥2,820.00');
  const openManualEntry = button('手动添加');
  const addManualItem = manualEntry.getByRole('button', { name: '加入已选商品', exact: true });
  await openManualEntry.click();
  await manualEntry.waitFor();
  assert.ok(await manualEntry.evaluate((form) => {
    const search = document.querySelector('.catalog-query').getBoundingClientRect();
    const action = document.querySelector('.catalog-manual-action').getBoundingClientRect();
    return search.bottom <= action.top && action.bottom <= form.getBoundingClientRect().top;
  }));
  assert.ok(await addManualItem.isDisabled());
  await page.keyboard.press('Escape');
  await manualEntry.waitFor({ state: 'hidden' });
  await expectTotal('¥2,820.00');

  const sampleItems = [
    { kind: '成品现货', name: '胡桃木边几', spec: '45 cm / 胡桃木', count: '2', unit: '件', price: '249.50', total: '¥3,319.00' },
    { kind: '配件', name: '加长黄铜拉手', spec: '160 mm / 拉丝黄铜', count: '1', unit: '副', price: '58.25', total: '¥3,377.25' },
    { kind: '服务', name: '夜间上门安装', spec: '工作日 20:00 后', count: '1', unit: '次', price: '180', total: '¥3,557.25' },
  ];
  const customNote = '台面四角倒圆，按客户确认的色板制作';
  for (const [index, sample] of sampleItems.entries()) {
    await openManualEntry.click();
    await manualEntry.getByText(sample.kind, { exact: true }).click();
    const isService = sample.kind === '服务';
    await manualEntry.getByPlaceholder(isService ? '请输入服务名称' : '请输入商品名称', { exact: true }).fill(sample.name);
    await manualEntry.getByPlaceholder(isService ? '请输入服务内容' : '请输入规格', { exact: true }).fill(sample.spec);
    const quantityInput = manualEntry.getByLabel('数量', { exact: true });
    await quantityInput.fill(sample.count);
    await quantityInput.press('Tab');
    if (isService) assert.equal(await manualEntry.getByPlaceholder('请输入计价单位').inputValue(), '次');
    await manualEntry.getByPlaceholder('请输入计价单位').fill(sample.unit);
    await manualEntry.getByPlaceholder('请输入单价', { exact: true }).fill(sample.price);
    if (isService) await capture('01-manual-entry.png');
    await addManualItem.click();
    await expectTotal(sample.total);
    const row = manualLine(index + 1);
    await row.getByText(sample.name, { exact: true }).waitFor();
    await row.getByText('手动添加', { exact: true }).waitFor();
    await row.getByText(sample.spec, { exact: true }).waitFor();
    assert.equal(await row.getAttribute('data-order-spec'), null);
    const customize = row.getByRole('button', { name: '定制', exact: true });
    assert.equal(await customize.getAttribute('aria-pressed'), 'false');
    await customize.click();
    assert.equal(await customize.getAttribute('aria-pressed'), 'true');
    if (!index) await row.locator('textarea').fill(customNote);
  }

  for (const id of ['812003-01', '630001-01']) {
    const customize = sku(id).getByRole('button', { name: '定制', exact: true });
    await customize.click();
    assert.equal(await customize.getAttribute('aria-pressed'), 'true');
    assert.equal(await sku(id).getByText('手动添加', { exact: true }).count(), 0);
  }
  await expectTotal('¥3,557.25');
  await manualLine(2).locator('.cashier-order-line__quantity').getByRole('button').last().click();
  await expectTotal('¥3,615.50');
  await button('核对订单').click();
  const orderReview = page.getByRole('dialog', { name: '核对订单', exact: true });
  await orderReview.waitFor();
  const reviewedManual = orderReview.getByRole('row').filter({ hasText: '胡桃木边几' });
  await reviewedManual.getByText('手动添加', { exact: true }).waitFor();
  await reviewedManual.getByText('定制', { exact: true }).waitFor();
  await reviewedManual.getByText(customNote, { exact: true }).waitFor();
  await reviewedManual.getByText('¥499.00', { exact: true }).waitFor();
  await orderReview.getByText('¥3,615.50', { exact: true }).waitFor();
  await button('返回收银台').click();

  await manualLine(3).locator('[data-line-total]').dragTo(dropZone);
  await expectTotal('¥3,435.50');
  await manualLine(2).press('Delete');
  await expectTotal('¥3,319.00');
  await searchInput.fill('胡桃木边几');
  await button('查询').click();
  await page.getByText('未找到可售商品', { exact: true }).waitFor();
  await manualLine(1).getByText('胡桃木边几', { exact: true }).waitFor();
  console.log('成品现货、配件、服务手动录入，来源标签、逐行定制、单价合计、核对与移除通过');

  await visit(wide, '#01');
  await expectTotal('¥2,820.00');
  await button('核对订单').click();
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
      '01-search-suggestions.png': wide,
      '01-compact.png': compact,
      '01-empty.png': wide,
      '01-manual-entry.png': wide,
    },
    verified: [
      '搜索框使用请输入商品名称/ID/服务，手动添加入口位于搜索框下方',
      '精确商品 ID、搜索联想及点击模糊查询中的商品均可确定主商品，搭配紧邻主商品展示',
      '搭配区标题为搭配套装，同一搭配商品的两个不同规格可分别拖入，主商品入单前也可添加',
      '切换商品更新搭配，移除其中一个规格时只恢复该规格可选',
      '主商品和搭配规格显示次级价格，搭配商品用独立底色和留白区分',
      '桌面四规格一行，主图 1:1 展示，三行规格的底边与主图对齐，多余规格局部滚动',
      '查询和联想仅显示本店已上架成品现货、配件和启用服务，联想使用方形缩略图',
      '已入单的规格标为浅蓝和勾选图标，同一规格重复拖拽或按 Enter 时数量不变',
      '订单缩略图与名称、规格、单价的三行高度一致，整行可拖回，数量控件可独立操作',
      '手动录入成品现货、配件和服务，可按各自的数量及计价单位核对单价和合计',
      '手动添加标签与定制标记可同时显示，定制要求跟随该条订单明细',
      '1225 × 860、820 × 440 搭配保留在待选区内，订单总价及核对可见，空态可直接搜索',
      '退出、浮层关闭顺序及离线无网络请求和页面错误',
    ],
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
