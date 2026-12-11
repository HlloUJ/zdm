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
const manualEntry = page.getByRole('dialog', { name: '添加商品', exact: true });
const manualLine = (id) => page.locator('[data-order-line="manual-' + id + '"]');
const noteDialog = page.getByRole('dialog', { name: '订单备注', exact: true });
const orderReview = page.getByRole('dialog', { name: '核对订单', exact: true });
const orderCreatedToast = page.locator('.zdm-admin-feedback').getByText('订单创建成功', { exact: true });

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
async function capture(file, keepPointer = false) {
  if (checkOnly) return;
  if (!keepPointer) await page.mouse.move(1, 1);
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
  const header = page.locator('.cashier-header');
  await header.getByRole('heading', { name: '收银台', exact: true }).waitFor();
  await header.locator('.cashier-header__logo .t-icon-wallet').waitFor();
  await header.getByRole('button', { name: '退出（或按ESC键）', exact: true }).waitFor();
  assert.equal(await page.locator('.cashier-order-footer').getByRole('button', { name: '退出（或按ESC键）' }).count(), 0);
  assert.equal(await searchInput.inputValue(), '云白岩板');
  assert.equal(await orders.count(), 3);
  assert.equal(await groups.count(), 2);
  assert.equal(await page.getByRole('heading', { name: '查询结果', exact: true }).count(), 0);
  assert.equal(await page.getByText(/个可售规格/).count(), 0);
  assert.equal(await page.getByRole('heading', { name: '待选商品', exact: true }).count(), 0);
  assert.equal(await page.getByText('浏览补选', { exact: true }).count(), 0);
  assert.equal(await button('重置').count(), 0);
  assert.equal(await page.getByPlaceholder('请选择门店分类').count(), 0);
  assert.equal(await button('查询').count(), 0);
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
  await button('下单').click();
  await orderReview.locator('[data-receipt-total]').getByText('¥7,180.00', { exact: true }).waitFor();
  await orderReview.getByText('¥2,180.00 × 2', { exact: true }).waitFor();
  const receiptFrame = page.locator('.cashier-receipt-dialog');
  const tallerReceiptHeight = await receiptFrame.evaluate((dialog) => dialog.offsetHeight);
  assert.ok(tallerReceiptHeight < desktop.height - 96);
  await capture('01-order-receipt.png');
  await page.keyboard.press('Escape');
  await orderReview.waitFor({ state: 'hidden' });
  assert.equal(await orderCreatedToast.count(), 0);

  await sku('812003-02').locator('.ds-pull').dragTo(page.locator('.cashier-order-summary'));
  await expectTotal('¥7,180.00');
  assert.equal(await page.locator('.ds-drop-active').count(), 0);
  await sku('812003-02').locator('[data-line-total]').dragTo(dropZone);
  await expectTotal('¥2,820.00');
  assert.equal(await sku('812003-02').count(), 0);
  assert.equal(await specCard('812003-02').getAttribute('draggable'), 'true');
  assert.equal(await sku('812003-01').count(), 1);
  await button('下单').click();
  await orderReview.locator('[data-receipt-total]').getByText('¥2,820.00', { exact: true }).waitFor();
  assert.ok(await receiptFrame.evaluate((dialog, height) => dialog.offsetHeight < height, tallerReceiptHeight));
  await page.keyboard.press('Escape');
  await orderReview.waitFor({ state: 'hidden' });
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
  assert.equal(await button('下单').isDisabled(), true);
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
  const orderFooter = page.locator('.cashier-order-footer');
  const emptyFooterBounds = await orderFooter.boundingBox();
  await searchInput.fill('810032');
  await searchInput.press('Enter');
  await specCard('810032-01').waitFor();
  assert.equal(await groups.count(), 1);
  await specCard('810032-01').dragTo(selectedZone);
  await expectTotal('¥32.00');
  assert.deepEqual(await orderFooter.boundingBox(), emptyFooterBounds);
  await specCard('810032-01').dragTo(selectedZone);
  await specCard('810032-01').dispatchEvent('keydown', { key: 'Enter', bubbles: true });
  await expectTotal('¥32.00');
  assert.equal(await sku('810032-01').locator('input').inputValue(), '1');
  await sku('810032-01').locator('.cashier-order-line__quantity').getByRole('button').last().click();
  await expectTotal('¥64.00');
  assert.equal(await orders.count(), 1);
  const accessoryLine = sku('810032-01');
  const accessoryCustomization = accessoryLine.getByRole('button', { name: '定制', exact: true });
  const accessoryHeight = (await accessoryLine.boundingBox()).height;
  await accessoryCustomization.click();
  assert.equal(await accessoryCustomization.getAttribute('aria-pressed'), 'true');
  assert.equal(await accessoryLine.locator('textarea').count(), 0);
  assert.equal((await accessoryLine.boundingBox()).height, accessoryHeight);
  await accessoryCustomization.click();
  assert.equal(await accessoryCustomization.getAttribute('aria-pressed'), 'false');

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
  await searchInput.press('Enter');
  await specCard('630012-01').waitFor();
  assert.equal(await groups.count(), 1);

  for (const unavailableId of ['812099', '720041', '720045', '630021']) {
    await searchInput.fill(unavailableId);
    await searchInput.press('Enter');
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
  const openNote = button('订单备注');
  const noteInput = noteDialog.getByPlaceholder('请输入备注', { exact: true });
  const addManualItem = manualEntry.getByRole('button', { name: '确认新增', exact: true });
  assert.ok(await openManualEntry.evaluate((entry) => {
    const pane = entry.closest('.ds-members-pane');
    const bounds = pane.getBoundingClientRect();
    const action = entry.getBoundingClientRect();
    const note = entry.previousElementSibling.getBoundingClientRect();
    const resultsBottom = pane.querySelector('.ds-drop-surface').getBoundingClientRect().bottom;
    return note.right <= action.left && action.top >= resultsBottom - 1 && action.bottom < bounds.bottom
      && action.left > bounds.left + bounds.width / 2;
  }));
  const placeOrderBounds = await button('下单').boundingBox();
  assert.ok(placeOrderBounds.width < (await orderFooter.boundingBox()).width / 2);
  assert.ok(await button('下单').evaluate((element) => {
    const icon = element.querySelector('.t-icon-file-add');
    const label = element.querySelector('.t-button__text');
    return icon && label && (icon.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING);
  }));
  assert.equal(await button('下单').locator('.t-icon-chevron-right').count(), 0);

  await openNote.click();
  await noteInput.waitFor();
  assert.equal(await noteDialog.getByText('备注：', { exact: true }).count(), 0);
  const noteGeometry = await noteInput.evaluate((input) => ({
    dialogWidth: input.closest('.t-dialog').offsetWidth,
    bodyWidth: input.closest('.t-dialog__body').offsetWidth,
    width: input.offsetWidth,
    height: input.offsetHeight,
    lineHeight: parseFloat(getComputedStyle(input).lineHeight),
  }));
  assert.equal(noteGeometry.dialogWidth, 480);
  assert.ok(Math.abs(noteGeometry.width - noteGeometry.bodyWidth) < 1, JSON.stringify(noteGeometry));
  assert.ok(noteGeometry.height >= noteGeometry.lineHeight * 4, JSON.stringify(noteGeometry));
  await capture('01-order-note.png');
  await page.keyboard.press('Escape');
  await noteDialog.waitFor({ state: 'hidden' });

  await openManualEntry.click();
  await manualEntry.waitFor();
  assert.equal(await manualEntry.locator('.t-form__item').count(), 4);
  await capture('01-manual-entry.png');
  await addManualItem.click();
  const validationToast = page.locator('.zdm-admin-feedback').getByText('表单校验未通过，请检查标红字段', { exact: true });
  await validationToast.waitFor();
  assert.equal(await validationToast.count(), 1);
  for (const message of ['请输入商品名称', '请输入规格', '请输入单价']) {
    const field = manualEntry.locator('.t-form__item').filter({ hasText: message });
    await field.getByText(message, { exact: true }).waitFor();
    await field.locator('.t-input.t-is-error').waitFor();
  }
  assert.equal(await manualEntry.locator('.admin-media-upload--invalid').count(), 0);
  const manualName = manualEntry.getByPlaceholder('请输入商品名称', { exact: true });
  await manualName.fill('编辑中的商品');
  await manualName.press('Tab');
  await manualEntry.getByText('请输入商品名称', { exact: true }).waitFor({ state: 'hidden' });
  assert.equal(await validationToast.count(), 1);
  await page.keyboard.press('Escape');
  await manualEntry.waitFor({ state: 'hidden' });
  await expectTotal('¥2,820.00');

  const sampleItems = [
    { name: '现场样品餐桌', spec: '1.5 m / 云白', price: '249.50', total: '¥3,069.50' },
    { name: '加长黄铜拉手', spec: '160 mm / 拉丝黄铜', price: '58.25', total: '¥3,377.25' },
    { name: '夜间上门安装', spec: '工作日 20:00 后', price: '180', total: '¥3,557.25' },
  ];
  const duplicateNames = [' 云白岩板餐桌 ', sampleItems[0].name];
  const duplicateNameTip = manualEntry.getByText('已选商品中已存在同名商品', { exact: true });
  for (const [index, sample] of sampleItems.entries()) {
    await openManualEntry.click();
    assert.equal(await manualName.inputValue(), '');
    const manualSpec = manualEntry.getByPlaceholder('请输入规格', { exact: true });
    await manualSpec.fill(sample.spec);
    await manualEntry.getByPlaceholder('请输入单价', { exact: true }).fill(sample.price);
    if (duplicateNames[index]) {
      const beforeAddition = await total.textContent();
      await manualName.fill(duplicateNames[index]);
      await addManualItem.click();
      await duplicateNameTip.waitFor();
      await manualEntry.locator('.t-form-item__name .t-input.t-is-error').waitFor();
      await validationToast.first().waitFor();
      assert.equal(await manualLine(index + 1).count(), 0);
      assert.equal(await total.textContent(), beforeAddition);
      assert.equal(await manualSpec.inputValue(), sample.spec);
    }
    await manualName.fill(sample.name);
    await duplicateNameTip.waitFor({ state: 'hidden' });
    if (!index) {
      await manualEntry.locator('input[type="file"]').setInputFiles(join(review, '../../bundle-home/assets/dining-table.jpg'));
      const uploadThumbnail = manualEntry.locator('.admin-media-upload img');
      await uploadThumbnail.waitFor();
      await uploadThumbnail.click();
      const picturePreview = page.locator('.zdm-media-preview');
      await picturePreview.locator('img').waitFor();
      await page.keyboard.press('Escape');
      await picturePreview.waitFor({ state: 'hidden' });
      assert.equal(await manualEntry.isVisible(), true);
    }
    await addManualItem.click();
    await manualEntry.waitFor({ state: 'hidden' });
    await expectTotal(sample.total);
    const row = manualLine(index + 1);
    await row.getByText(sample.name, { exact: true }).waitFor();
    const sourceTag = row.locator('.cashier-order-line__tags .t-tag--warning');
    await sourceTag.getByText('手动添加', { exact: true }).waitFor();
    await row.getByText(sample.spec, { exact: true }).waitFor();
    assert.equal(await row.getAttribute('data-order-spec'), null);
    assert.equal(await row.locator('.cashier-order-line__quantity input').inputValue(), '1');
    const picture = row.locator('.bo-thumb img');
    const imageMime = await picture.evaluate((element) => element.src.match(/^data:image\/([^;,]+)/)?.[1]);
    assert.equal(imageMime, index ? 'png' : 'jpeg');
    const customize = row.getByRole('button', { name: '定制', exact: true });
    assert.equal(await customize.getAttribute('aria-pressed'), 'false');
    await customize.click();
    assert.equal(await customize.getAttribute('aria-pressed'), 'true');
    assert.equal(await row.locator('textarea').count(), 0);
    const sourceBounds = await sourceTag.boundingBox();
    const customizeBounds = await customize.boundingBox();
    assert.ok(sourceBounds.x + sourceBounds.width <= customizeBounds.x);
    assert.ok(Math.abs(sourceBounds.y + sourceBounds.height / 2 - customizeBounds.y - customizeBounds.height / 2) < 1);
    if (!index) {
      await row.locator('.cashier-order-line__quantity').getByRole('button').last().click();
      await expectTotal('¥3,319.00');
    }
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

  const footerBeforeNote = await orderFooter.boundingBox();
  const noteSummary = orderFooter.locator('.cashier-footer-note__summary');
  const noteTooltip = page.locator('.cashier-footer-note-tooltip__text:visible');
  await openNote.click();
  const note = '周六 15:30 后送货，出发前请提前半小时联系。送货地址是南区 3 栋 2 单元 1602 室。'
    + '车辆可从南门进入，停在 A-7 卸货位，进入小区前联系门岗登记。餐桌请先搬进餐厅，桌面靠窗摆放。'
    + '餐椅和隔热餐垫放在餐边柜旁，同城配送请和安装师傅约同一时段。'
    + '安装完请检查桌腿与地面是否平稳，保留保修卡和安装说明。纸箱先放玄关，客户检查完再带走。'
    + '如需改期，请先确认客户新的到家时间，再通知配送和安装。谢谢！';
  assert.equal(note.length, 200);
  await noteInput.fill(note);
  await page.keyboard.insertText('余');
  assert.equal(await noteInput.inputValue(), note);
  await noteDialog.getByText('200/200', { exact: true }).waitFor();
  await noteDialog.getByRole('button', { name: '确认保存', exact: true }).click();
  await noteDialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.querySelector('.cashier-footer-note__summary')?.textContent.endsWith('...'));
  const wideSummary = await noteSummary.textContent();
  assert.ok(wideSummary.endsWith('...') && note.startsWith(wideSummary.slice(0, -3)));
  assert.ok(await noteSummary.evaluate((element) => element.offsetHeight === 2 * parseFloat(getComputedStyle(element).lineHeight)));
  assert.deepEqual(await orderFooter.boundingBox(), footerBeforeNote);
  await page.setViewportSize(compact);
  await page.waitForFunction((length) =>
    document.querySelector('.cashier-footer-note__summary').textContent.length < length, wideSummary.length);
  await page.setViewportSize(wide);
  await orderFooter.getByText(wideSummary, { exact: true }).waitFor();
  await page.locator('.ds-members').evaluate((list) => { list.scrollTop = 0; });
  await noteSummary.hover();
  await noteTooltip.waitFor();
  assert.equal(await noteTooltip.textContent(), note);
  await page.locator('.zdm-admin-feedback').filter({ hasText: '已保存' }).first().waitFor({ state: 'hidden' });
  await capture('01-order-note-summary.png', true);
  await page.mouse.move(1, 1);
  await noteTooltip.waitFor({ state: 'hidden' });

  await openNote.click();
  assert.equal(await noteInput.inputValue(), note);
  await noteInput.fill('取消后不保留的草稿');
  await page.keyboard.press('Escape');
  await noteDialog.waitFor({ state: 'hidden' });

  await button('下单').click();
  await orderReview.waitFor();
  const reviewedManual = orderReview.getByRole('row').filter({ hasText: '现场样品餐桌' });
  await reviewedManual.locator('.t-tag--warning').getByText('手动添加', { exact: true }).waitFor();
  await reviewedManual.getByText('定制', { exact: true }).waitFor();
  await reviewedManual.getByText('¥499.00', { exact: true }).waitFor();
  await orderReview.getByText('¥3,615.50', { exact: true }).waitFor();
  const receiptNote = orderReview.locator('.order-receipt__note .cashier-footer-note__summary');
  await receiptNote.filter({ hasText: /^备注：.*\.\.\.$/ }).waitFor();
  const receiptSummary = await receiptNote.textContent();
  assert.ok(note.startsWith(receiptSummary.slice('备注：'.length, -3)));
  assert.ok(await receiptNote.evaluate((element) =>
    element.offsetHeight === 2 * parseFloat(getComputedStyle(element).lineHeight)));
  await receiptNote.hover();
  await noteTooltip.waitFor();
  assert.equal(await noteTooltip.textContent(), note);
  await page.mouse.move(1, 1);
  await noteTooltip.waitFor({ state: 'hidden' });

  await page.setViewportSize(cramped);
  await page.waitForFunction(() => {
    const dialog = document.querySelector('.cashier-receipt-dialog');
    return dialog && Math.abs(dialog.getBoundingClientRect().height - dialog.offsetHeight) < 1;
  });
  const receiptList = orderReview.getByRole('region', { name: '商品列表', exact: true });
  const receiptBounds = await receiptList.evaluate((list) => {
    const body = list.closest('.t-dialog__body');
    const frame = list.closest('.t-dialog').getBoundingClientRect();
    return {
      top: frame.top,
      bottomGap: window.innerHeight - frame.bottom,
      listHeight: list.clientHeight,
      overflow: list.scrollHeight - list.clientHeight,
      bodyOverflow: body.scrollHeight - body.clientHeight,
      scrollbarWidth: getComputedStyle(list).scrollbarWidth,
      scrollbarDisplay: getComputedStyle(list, '::-webkit-scrollbar').display,
    };
  });
  assert.ok(receiptBounds.top >= 47 && receiptBounds.bottomGap >= 47, JSON.stringify(receiptBounds));
  assert.ok(receiptBounds.listHeight > 0 && receiptBounds.overflow > 0, JSON.stringify(receiptBounds));
  assert.ok(receiptBounds.bodyOverflow <= 1, JSON.stringify(receiptBounds));
  assert.equal(receiptBounds.scrollbarWidth, 'none');
  assert.equal(receiptBounds.scrollbarDisplay, 'none');
  const receiptConfirm = orderReview.getByRole('button', { name: '确认', exact: true });
  const confirmBounds = await receiptConfirm.boundingBox();
  const anchoredTotals = orderReview.locator('.order-receipt__totals');
  const totalsBounds = await anchoredTotals.boundingBox();
  await receiptList.hover();
  await page.mouse.wheel(0, 1000);
  await page.waitForFunction(() => document.querySelector('.order-receipt__list').scrollTop > 0);
  assert.deepEqual(await anchoredTotals.boundingBox(), totalsBounds);
  assert.deepEqual(await receiptConfirm.boundingBox(), confirmBounds);
  await page.mouse.wheel(0, -1000);
  await page.waitForFunction(() => document.querySelector('.order-receipt__list').scrollTop === 0);
  await page.keyboard.press('Escape');
  await orderReview.waitFor({ state: 'hidden' });
  await page.setViewportSize(wide);
  assert.equal(await orderCreatedToast.count(), 0);
  await expectTotal('¥3,615.50');

  await button('删除订单备注').click();
  await noteSummary.waitFor({ state: 'hidden' });
  await openNote.click();
  assert.equal(await noteInput.inputValue(), '');
  await noteInput.fill('周六到店自提。');
  await noteDialog.getByRole('button', { name: '确认保存', exact: true }).click();
  await noteDialog.waitFor({ state: 'hidden' });
  assert.equal(await noteSummary.textContent(), '周六到店自提。');
  assert.equal(await noteSummary.getAttribute('tabindex'), null);
  await button('删除订单备注').click();
  await noteSummary.waitFor({ state: 'hidden' });
  assert.deepEqual(await orderFooter.boundingBox(), footerBeforeNote);

  await manualLine(3).locator('[data-line-total]').dragTo(dropZone);
  await expectTotal('¥3,435.50');
  assert.equal(await manualLine(3).count(), 0);
  assert.equal(await dropZone.getByText('夜间上门安装', { exact: true }).count(), 0);
  await manualLine(2).press('Delete');
  await expectTotal('¥3,319.00');
  await searchInput.fill('现场样品餐桌');
  await searchInput.press('Enter');
  await page.getByText('未找到可售商品', { exact: true }).waitFor();
  await manualLine(1).getByText('现场样品餐桌', { exact: true }).waitFor();
  console.log('添加商品、定制标签、备注布局和上限、下单及拖回删除通过');

  await searchInput.fill('812003');
  await searchInput.press('Enter');
  await pairingResults.waitFor();
  await openNote.click();
  await noteInput.fill('周六到店自提。');
  await noteDialog.getByRole('button', { name: '确认保存', exact: true }).click();
  await noteDialog.waitFor({ state: 'hidden' });
  await button('下单').click();
  await orderReview.getByText('备注：周六到店自提。', { exact: true }).waitFor();
  assert.equal(await receiptNote.getAttribute('tabindex'), null);
  await receiptConfirm.click();
  await orderReview.waitFor({ state: 'hidden' });
  await orderCreatedToast.waitFor();
  assert.equal(await orderCreatedToast.count(), 1);
  await expectTotal('-');
  assert.equal(await orders.count(), 0);
  assert.equal(await manualLine(1).count(), 0);
  assert.equal(await noteSummary.count(), 0);
  assert.equal(await pairingResults.count(), 0);
  assert.equal(await searchInput.inputValue(), '');
  assert.equal(await button('下单').isDisabled(), true);
  await page.waitForFunction(() => document.activeElement === document.querySelector('.catalog-query input'));
  console.log('小票限高、无滚动条滑动、确认提示成功与收银台初始化通过');

  await visit(wide, '#01');
  await expectTotal('¥2,820.00');
  await button('下单').click();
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
      '01-order-note.png': wide,
      '01-order-note-summary.png': wide,
      '01-order-receipt.png': desktop,
    },
    verified: [
      '搜索框使用请输入商品名称/ID/服务，按回车或从联想项进入规格',
      '查询后直接显示商品和可售规格，省略结果标题及数量栏',
      '精确商品 ID、搜索联想及点击模糊查询中的商品均可确定主商品，搭配紧邻主商品展示',
      '搭配区标题为搭配套装，同一搭配商品的两个不同规格可分别拖入，主商品入单前也可添加',
      '切换商品更新搭配，移除其中一个规格时只恢复该规格可选',
      '主商品和搭配规格显示次级价格，搭配商品用独立底色和留白区分',
      '桌面四规格一行，主图 1:1 展示，三行规格的底边与主图对齐，多余规格局部滚动',
      '查询和联想仅显示本店已上架成品现货、配件和启用服务，联想使用方形缩略图',
      '已入单的规格标为浅蓝和勾选图标，同一规格重复拖拽或按 Enter 时数量不变',
      '订单缩略图与名称、规格、单价的三行高度一致，整行可拖回，数量控件可独立操作',
      '已选商品右下角提供订单备注和手动添加，订单备注在左，最多可输入200个字符并随单核对',
      '订单备注使用480px公共弹窗，输入框占满正文宽度并初始显示四行',
      '底部备注最多两行，超长显示三个点并悬浮查看全文，删除后备注编辑框为空',
      '空单和有商品时，订单总价区的高度与位置一致',
      '手动添加时按已选商品校验同名，名称字段标红且表单提示拦截，其他输入保留',
      '添加商品可上传图片或使用默认图，商品名称、规格和单价同时校验并按统一文案反馈',
      '手动录入成品现货、配件和服务，拖回左侧直接移除且不出现在候选区',
      '定制可独立切换，橙色手动添加标签排在定制前，两者随订单明细核对',
      '顶部栏左侧为收银台标识和标题，退出在右侧，底部下单使用前置单据图标',
      '订单核对使用窄幅小票，逐项显示规格、单价乘数量和小计，底部固定显示数量及总价',
      '小票备注用次级文字显示前缀备注：，最多两行，超长以三个点收尾，悬浮可查看全文',
      '核对弹窗随小票内容伸缩，较矮视口中仅商品列表滚动，隐藏滚动条并预留上下间距',
      '确认后只提示一次订单创建成功，页面留在收银台，清空商品、备注、搜索与搭配并聚焦搜索框',
      '1225 × 860、820 × 440 搭配保留在待选区内，订单总价及核对可见，空态可直接搜索',
      '退出、浮层关闭顺序及离线无网络请求和页面错误',
    ],
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
