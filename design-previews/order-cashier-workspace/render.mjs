import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const review = join(dirname(fileURLToPath(import.meta.url)), 'review');
const html = pathToFileURL(join(review, 'preview.html')).href;
const viewport = { width: 1440, height: 900 };
const deviceScaleFactor = 1.5;
const files = [
  ['01', '01-card-expand.png'],
  ['02', '02-spec-drawer.png'],
  ['03', '03-three-columns.png'],
  ['04', '04-drag-and-pick.png'],
  ['05', '05-batch-specs.png'],
];
const capturePlan = process.argv.find((argument) => argument.startsWith('--plan='))?.slice('--plan='.length);
const captureFiles = capturePlan ? files.filter(([plan]) => plan === capturePlan) : files;
assert.ok(captureFiles.length, '没有匹配的效果图方案');
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport, deviceScaleFactor, locale: 'zh-CN', reducedMotion: 'reduce', offline: true });
const page = await context.newPage();
page.setDefaultTimeout(6500);
const errors = [];
const requests = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('request', (request) => { if (/^https?:/.test(request.url())) requests.push(request.url()); });

const cart = page.locator('.order-panel');
const total = cart.locator('[data-order-total]');
const orderItems = cart.locator('[data-order-spec]');
const product = (id) => page.locator('[data-product="' + id + '"]');
const button = (name) => page.getByRole('button', { name, exact: true });
const type = (name) => page.locator('.catalog-query__tabs').getByText(name, { exact: true }).click();

async function visit(id, capture = true) {
  const base = html + (capture ? '?capture' : '');
  await page.goto(base + '#' + id);
  await page.reload();
  await page.locator('.cashier[data-plan="' + id + '"]').waitFor();
}
async function expectTotal(amount) {
  await total.getByText(amount, { exact: true }).waitFor();
}
async function confirmAssets() {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (image) => image.decode()));
  });
}

try {
  if (!process.argv.includes('--check-only')) for (const [id, file] of captureFiles) {
    await visit(id);
    await expectTotal('¥2,820.00');
    assert.equal(await orderItems.count(), 3);
    assert.equal(await page.getByRole('radio', { name: '套装', exact: true }).count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
    await confirmAssets();
    if (id === '02') await page.getByRole('dialog').getByText('1.6 m / 云白', { exact: true }).waitFor();
    if (id === '05') await button('加入 2 个规格').waitFor();
    await page.screenshot({ path: join(review, file), animations: 'disabled' });
  }
  if (!process.argv.includes('--check-only')) console.log('已渲染方案 ' + captureFiles.map(([id]) => id).join('、'));

  await visit('01');
  assert.equal(await page.locator('.cashier__header').count(), 0);
  assert.equal(await page.locator('.ds-receipt tfoot [data-order-total]').count(), 1);
  assert.equal(await page.locator('.t-dialog__footer--fullscreen').getByRole('button', { name: '核对订单' }).count(), 1);
  await button('加入已选商品').click();
  await expectTotal('¥5,000.00');
  assert.equal(await orderItems.count(), 4);
  assert.equal(await cart.locator('[data-order-spec="812003-02"]').count(), 1);
  await button('核对订单').click();
  await page.getByRole('dialog').getByText('¥5,000.00', { exact: true }).waitFor();
  await button('返回收银台').click();
  const addedQuantity = cart.locator('[data-order-spec="812003-02"] input');
  await addedQuantity.fill('2');
  await addedQuantity.press('Tab');
  await expectTotal('¥7,180.00');
  await button('移除 云白岩板餐桌 1.6 m / 云白').click();
  await expectTotal('¥2,820.00');

  await visit('02');
  const drawer = page.getByRole('dialog');
  await drawer.getByText('浅灰', { exact: true }).click();
  await drawer.getByText('1.6 m / 浅灰', { exact: true }).waitFor();
  await button('加入已选商品').click();
  await expectTotal('¥5,010.00');
  assert.equal(await cart.locator('[data-order-spec="812003-03"]').count(), 1);

  await visit('03');
  await page.locator('.spec-panel').getByText('1.4 m / 云白', { exact: true }).click();
  await button('加入已选商品').click();
  await expectTotal('¥4,800.00');
  assert.equal(await orderItems.count(), 3);

  await visit('04');
  await button('取消待选规格').click();
  await product('812003').dragTo(page.locator('.drop-target'), { sourcePosition: { x: 12, y: 138 } });
  await page.locator('.drop-picker').waitFor();
  await expectTotal('¥2,820.00');
  assert.equal(await orderItems.count(), 3);
  assert.equal(await button('加入已选商品').isDisabled(), true);
  await page.getByPlaceholder('请选择规格').click();
  await page.getByText('1.6 m / 云白 · ¥2,180.00', { exact: true }).click();
  await button('加入已选商品').click();
  await expectTotal('¥5,000.00');

  await visit('05');
  await button('加入 2 个规格').click();
  await expectTotal('¥7,190.00');
  assert.equal(await orderItems.count(), 5);
  assert.equal(await cart.locator('[data-order-spec="812003-02"]').count(), 1);
  assert.equal(await cart.locator('[data-order-spec="812003-03"]').count(), 1);
  const count = cart.locator('[data-order-spec="812003-02"] input');
  await count.fill('2');
  await count.press('Tab');
  await expectTotal('¥9,370.00');
  console.log('卡下展开、抽屉、固定规格栏、拖入待选及批量加入通过');

  await page.setViewportSize({ width: 1745, height: 860 });
  await visit('01', false);
  const layout = await page.evaluate(() => {
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    const tabs = box('.catalog-query__tabs');
    const fields = box('.catalog-query .t-auto-complete');
    const members = box('.ds-members-pane');
    const receipt = box('.ds-receipt-pane');
    const footer = box('.t-dialog__footer--fullscreen');
    return { queryOffset: Math.abs(tabs.top - fields.top), membersHeight: members.height, receiptHeight: receipt.height, footerBottom: footer.bottom };
  });
  assert.ok(layout.queryOffset < 2);
  assert.ok(Math.abs(layout.membersHeight / layout.receiptHeight - 1.04) < 0.01);
  assert.ok(layout.footerBottom <= 860);
  assert.equal(await page.getByText('仅看有货', { exact: true }).count(), 0);
  await button('从空单体验').click();
  await expectTotal('-');
  assert.equal(await page.locator('.ds-empty-drop').count(), 1);
  assert.equal(await button('核对订单').isDisabled(), true);
  await button('云白岩板餐桌 选规格').click();
  assert.equal(await button('加入已选商品').isDisabled(), true);
  assert.equal(await page.getByRole('radio', { name: '1.8 m / 云白', exact: true }).isDisabled(), true);
  await type('套装');
  await product('960012').waitFor();
  assert.equal(await page.locator('[data-product]').count(), 1);
  await button('岩板餐桌椅组合 加入').click();
  await expectTotal('¥3,200.00');
  await type('服务');
  assert.equal(await page.locator('[data-product]').count(), 2);
  assert.equal(await product('630021').count(), 0);
  await type('配件');
  assert.equal(await product('720045').count(), 0);
  assert.equal(await product('720041').count(), 0);
  await page.getByPlaceholder('请输入商品名称/ID').fill('810032');
  await button('查询').click();
  assert.equal(await page.locator('[data-product]').count(), 1);
  await product('810032').waitFor();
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
  await product('810032').waitFor();
  await type('成品');
  assert.equal(await page.locator('[data-product]').count(), 3);
  await button('恢复示例订单').click();
  await expectTotal('¥2,820.00');
  await page.getByText('03 三栏工作台', { exact: true }).click();
  await page.locator('.cashier[data-plan="03"]').waitFor();
  await type('配件');
  await page.getByText('仅看有货', { exact: true }).click();
  await button('查询').click();
  await product('720045').waitFor();
  assert.equal(await product('720041').count(), 0);
  assert.equal(await button('透明防撞护角 不可选').isDisabled(), true);
  await page.getByText('01 卡片下展开', { exact: true }).click();
  await page.locator('.t-dialog__footer--fullscreen').getByRole('button', { name: '退出' }).click();
  await button('打开收银台').click();
  await page.locator('.cashier[data-plan="01"]').waitFor();
  console.log('离线预览的空单、资格过滤、库存、订单明细和切换通过');

  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  await writeFile(join(review, 'render.json'), JSON.stringify({
    viewport, deviceScaleFactor, chromium: browser.version(), files: Object.fromEntries(files), locale: 'zh-CN',
    verified: [
      '五案使用同一示例订单和 1440 × 900 的效果图视口',
      '01 在 1745 × 860 复核无顶部标题栏、同行查询、上下分区、原生底栏、空态及合计行',
      '选定规格后才记入订单，不同规格分行，同一规格数量合并',
      '右侧抽屉按长度和颜色选规格，拖放后先进入待选区，批量一次加入多个规格',
      '报价单价和订单总价、调数量、移除行及核对订单',
      '订单空态、套装和服务范围、排除仓库商品、已售完禁选、名称/ID 联想查询、门店分类及跨类型清理、重置',
      '方案切换、从空单体验、退出和重开，离线无网络请求和页面错误',
    ],
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
