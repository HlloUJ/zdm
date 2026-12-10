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
const sku = (id) => page.locator('[data-order-spec="' + id + '"]');
const card = (id) => page.locator('[data-product="' + id + '"]');
const specCard = (id) => page.locator('[data-catalog-spec="' + id + '"]');
const button = (name) => page.getByRole('button', { name, exact: true });
const type = (name) => page.locator('.catalog-query__tabs').getByText(name, { exact: true }).click();
const dropZone = page.locator('.ds-catalog-pane .ds-catalog-scroll');
const selectedZone = page.locator('.ds-members-pane > .ds-drop-surface');

async function visit(viewport, suffix) {
  await page.setViewportSize(viewport);
  const url = html + suffix;
  if (page.url() === url) await page.reload();
  else await page.goto(url);
  await page.locator('.cashier[data-plan="01"]').waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (image) => image.decode()));
  });
}
async function expectTotal(amount) {
  await total.getByText(amount, { exact: true }).waitFor();
}
async function capture(file) {
  if (!checkOnly) await page.screenshot({ path: join(review, file), animations: 'disabled' });
}
async function selectSpec(name) {
  const radio = page.getByRole('radio', { name, exact: true });
  await page.locator('#inline-picker label').filter({ has: radio }).click();
}
async function layout() {
  return page.evaluate(() => {
    const el = (selector) => document.querySelector(selector);
    const box = (selector) => el(selector).getBoundingClientRect();
    const query = el('.ds-query-row');
    const body = el('.cashier__body');
    const tracks = getComputedStyle(el('.ds-workspace')).gridTemplateColumns.split(' ').map(parseFloat);
    return {
      queryOffset: Math.abs(box('.ds-kind-tabs').top - box('.t-auto-complete').top),
      queryOverflow: query.scrollWidth - query.clientWidth,
      bodyOverflow: body.scrollHeight - body.clientHeight,
      bodyWidth: document.documentElement.scrollWidth,
      split: tracks[0] / el('.ds-workspace').clientWidth,
      paneTopOffset: Math.abs(box('.ds-catalog-pane').top - box('.ds-members-pane').top),
      footerBottom: box('.t-dialog__footer--fullscreen').bottom,
    };
  });
}

try {
  await visit(desktop, '?capture#01');
  await expectTotal('¥2,820.00');
  assert.equal(await orders.count(), 3);
  assert.equal(await page.locator('.cashier-product-card button').count(), 0);
  assert.equal(await page.locator('[data-product][draggable="true"]').count(), 0);
  assert.equal(await specCard('812003-02').getAttribute('draggable'), 'true');
  assert.equal(await specCard('812003-04').getAttribute('draggable'), 'false');
  assert.equal(await page.locator('.ds-members th').getByText('操作', { exact: true }).count(), 0);
  assert.equal(await page.locator('.ds-members .ds-grip:visible').count(), 3);
  assert.equal(await page.getByRole('radio', { name: '套装', exact: true }).count(), 1);
  assert.equal(await page.locator('.ds-receipt tfoot [data-order-total]').count(), 1);
  const sizes = await page.locator('.ds-members tbody tr').evaluateAll((rows) => rows.map((row) => ({
    image: row.querySelector('.bo-thumb').getBoundingClientRect().height,
    nameAndSpec: row.querySelector('.cashier-member-copy').getBoundingClientRect().height,
  })));
  assert.ok(sizes.every(({ image, nameAndSpec }) => image === 44 && nameAndSpec <= image));
  await capture('01-card-expand.png');

  await specCard('812003-02').dragTo(selectedZone);
  await expectTotal('¥5,000.00');
  assert.equal(await orders.count(), 4);
  const addedQuantity = sku('812003-02').locator('input');
  await addedQuantity.fill('2');
  await addedQuantity.press('Tab');
  await expectTotal('¥7,180.00');
  await button('核对订单').click();
  await page.getByRole('dialog').getByText('¥7,180.00', { exact: true }).waitFor();
  await button('返回收银台').click();

  await sku('812003-02').locator('.ds-pull').dragTo(page.locator('.ds-receipt-pane'));
  await expectTotal('¥7,180.00');
  assert.equal(await page.locator('.ds-drop-active').count(), 0);
  await sku('812003-02').locator('.cashier-member-copy').dragTo(dropZone);
  await expectTotal('¥2,820.00');
  assert.equal(await sku('812003-02').count(), 0);
  assert.equal(await sku('812003-01').count(), 1);
  await sku('812003-01').locator('.ds-pull').dragTo(dropZone);
  await expectTotal('¥840.00');
  await sku('630001-01').locator('.ds-pull').press('Delete');
  await expectTotal('¥720.00');
  assert.equal(await orders.count(), 1);
  console.log('具体规格可拖入已选区，移除按规格生效，非有效落点保持订单');

  await visit(compact, '?capture#01');
  await button('收起规格').click();
  const narrow = await layout();
  assert.equal(narrow.bodyWidth, compact.width);
  assert.ok(narrow.queryOffset < 2);
  assert.ok(Math.abs(narrow.split - 0.6) < 0.005);
  assert.equal(narrow.paneTopOffset, 0);
  assert.ok(narrow.footerBottom <= compact.height);
  await capture('01-compact.png');

  await visit(cramped, '#01');
  const extreme = await layout();
  assert.equal(extreme.bodyWidth, cramped.width);
  assert.ok(extreme.queryOffset < 2 && extreme.queryOverflow > 0);
  assert.ok(extreme.bodyOverflow > 0);
  assert.ok(Math.abs(extreme.split - 0.6) < 0.005);
  assert.equal(extreme.paneTopOffset, 0);
  assert.ok(extreme.footerBottom <= cramped.height);
  assert.equal(await page.locator('.ds-members .ds-grip:visible').count(), 0);
  assert.equal(await page.locator('.ds-pull[draggable="true"]').count(), 3);
  assert.equal(await page.getByRole('radio', { name: '02 右侧抽屉' }).count(), 0);
  console.log('窄宽保持分栏和同行查询，空间不足时局部滚动');

  await visit(wide, '?capture&empty#01');
  await expectTotal('-');
  assert.equal(await page.locator('.ds-empty-drop .t-icon').count(), 1);
  await page.locator('.ds-empty-drop').getByText('将规格卡片拖到这里', { exact: true }).waitFor();
  assert.equal(await page.locator('.ds-empty-drop').evaluate((el) => getComputedStyle(el).borderStyle), 'dashed');
  assert.equal(await button('核对订单').isDisabled(), true);
  await capture('01-empty.png');

  await visit(wide, '#01');
  await button('从空单体验').click();
  await expectTotal('-');
  await card('812003').locator('img').dragTo(selectedZone);
  assert.equal(await orders.count(), 0);
  await button('云白岩板餐桌').click();
  await expectTotal('-');
  assert.equal(await button('加入已选商品').isDisabled(), true);
  assert.equal(await page.getByRole('radio', { name: '1.8 m / 云白', exact: true }).isDisabled(), true);
  await specCard('812003-04').dragTo(selectedZone);
  assert.equal(await orders.count(), 0);

  await specCard('812003-02').dragTo(selectedZone);
  await expectTotal('¥2,180.00');
  assert.equal(await sku('812003-02').count(), 1);
  await specCard('812003-02').dragTo(selectedZone);
  await expectTotal('¥4,360.00');
  assert.equal(await orders.count(), 1);
  const quantity = sku('812003-02').locator('input');
  await quantity.fill('1');
  await quantity.press('Tab');
  await expectTotal('¥2,180.00');

  await type('配件');
  assert.equal(await card('720041').count(), 0);
  assert.equal(await card('720045').count(), 0);
  await page.getByPlaceholder('请输入商品名称/ID').fill('810032');
  await button('查询').click();
  assert.equal(await page.locator('[data-product]').count(), 1);
  await button('重置').click();
  assert.equal(await page.locator('[data-product]').count(), 3);
  await page.getByPlaceholder('请输入商品名称/ID').fill('黄铜');
  await page.getByText('810032', { exact: true }).click();
  assert.equal(await page.getByPlaceholder('请输入商品名称/ID').inputValue(), '黄铜拉手');
  await button('查询').click();
  assert.equal(await page.locator('[data-product]').count(), 1);
  await button('重置').click();
  await page.getByPlaceholder('请选择门店分类').click();
  await page.locator('.t-tree').getByText('拉手', { exact: true }).click();
  await button('查询').click();
  assert.equal(await page.locator('[data-product]').count(), 1);
  await button('黄铜拉手').click();
  await selectSpec('96 mm');
  await button('加入已选商品').click();
  await expectTotal('¥2,212.00');
  await type('成品');
  assert.equal(await page.locator('[data-product]').count(), 3);

  await type('套装');
  assert.equal(await page.locator('[data-product]').count(), 0);
  await page.getByText('套装暂未展示', { exact: true }).waitFor();
  await type('服务');
  assert.equal(await page.locator('[data-product]').count(), 2);
  assert.equal(await card('630021').count(), 0);
  await button('上门安装').click();
  await expectTotal('¥2,212.00');
  await page.getByRole('radio', { name: '单次服务', exact: true }).waitFor();
  await button('加入已选商品').click();
  await expectTotal('¥2,332.00');

  await button('恢复示例订单').click();
  await expectTotal('¥2,820.00');
  await button('核对订单').click();
  const orderReview = page.getByRole('dialog', { name: '核对订单', exact: true });
  await orderReview.waitFor();
  await page.keyboard.press('Escape');
  await orderReview.waitFor({ state: 'hidden' });
  await expectTotal('¥2,820.00');

  await page.getByPlaceholder('请选择门店分类').click();
  await page.locator('.t-tree').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.t-tree').waitFor({ state: 'hidden' });
  await expectTotal('¥2,820.00');

  await page.getByPlaceholder('请输入商品名称/ID').fill('黄铜');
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
  console.log('筛选、合计、Esc 优先关闭浮层以及点击或按 Esc 退出通过');

  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  await writeFile(join(review, 'render.json'), JSON.stringify({
    plan: '01', deviceScaleFactor, chromium: browser.version(), locale: 'zh-CN',
    files: {
      '01-card-expand.png': desktop,
      '01-compact.png': compact,
      '01-empty.png': wide,
    },
    verified: [
      '只保留方案 01，类别页签保留套装，套装示例暂缓',
      '整卡仅点击查看规格，商品卡片与售罄规格不能拖入订单',
      '具体规格可拖入空订单和有明细的订单，同规格合并，不同规格分行',
      '移除操作列，已选规格可拖回候选区，非有效落点保持原订单',
      '标准字号，两行内容不超过 44px 缩略图，空态沿用组合套装虚线容器',
      '1225 × 860、820 × 440 保持左右分栏、同行查询和局部滚动',
      '名称/ID、分类筛选、数量和金额，离线无网络请求和页面错误',
      '退出文案与新增组合套装一致，支持 Esc 退出，浮层先关闭',
    ],
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
