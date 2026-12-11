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
const pairingButton = (id) => sku(id).getByRole('button', { name: '搭配商品', exact: true });
const card = (id) => page.locator('[data-product="' + id + '"]');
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
    const query = el('.ds-query-row');
    const tracks = getComputedStyle(el('.ds-workspace')).gridTemplateColumns.split(' ').map(parseFloat);
    const catalog = el('.ds-catalog-scroll');
    const chosen = el('.ds-members');
    return {
      searchAboveBrowse: box('.catalog-search-row').bottom <= box('.ds-query-row').top,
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
  assert.equal(await page.locator('.cashier-product-card').count(), 0);
  assert.equal(await page.locator('#inline-picker').count(), 0);
  assert.equal(await page.locator('[data-product][draggable="true"]').count(), 0);
  assert.equal(await specCard('812003-02').getAttribute('draggable'), 'true');
  assert.equal(await specCard('812003-04').count(), 0);
  await specCard('812003-02').getByText('6', { exact: true }).waitFor();
  await specCard('812003-02').getByText('¥2,180.00', { exact: true }).waitFor();
  assert.equal(await page.locator('.order-panel table').count(), 0);
  assert.equal(await page.getByRole('radio', { name: '套装', exact: true }).count(), 0);
  assert.equal(await page.locator('.catalog-query__tabs input').count(), 4);
  assert.equal(await page.locator('.cashier-order-footer [data-order-total]').count(), 1);
  await sku('812019-01').locator('.cashier-order-line__unit').getByText('¥360.00', { exact: true }).waitFor();
  await sku('812019-01').locator('[data-line-total]').getByText('¥720.00', { exact: true }).waitFor();
  const sizes = await orders.evaluateAll((rows) => rows.map((row) => ({
    image: row.querySelector('.bo-thumb').getBoundingClientRect().height,
    nameAndSpec: row.querySelector('.cashier-member-copy').getBoundingClientRect().height,
  })));
  assert.ok(sizes.every(({ image, nameAndSpec }) => image === 44 && nameAndSpec <= image));
  await capture('01-search-results.png');

  await pairingButton('812003-01').click();
  await pairingResults.getByRole('heading', { name: '搭配商品', exact: true }).waitFor();
  await pairingResults.getByText('已选 云白岩板餐桌 · 1.4 m / 云白', { exact: true }).waitFor();
  assert.equal(await pairingResults.locator('.catalog-result').count(), 2);
  assert.equal(await specCard('720042-01').getAttribute('draggable'), 'true');
  await specCard('720042-01').getByText('22', { exact: true }).waitFor();
  await specCard('720042-01').getByText('¥28.00', { exact: true }).waitFor();
  await expectTotal('¥2,820.00');
  await capture('01-pairing.png');
  await button('关闭搭配商品').click();
  await pairingResults.waitFor({ state: 'hidden' });
  assert.equal(await searchInput.inputValue(), '云白岩板');
  assert.equal(await groups.count(), 2);

  await specCard('812003-02').dragTo(selectedZone);
  await expectTotal('¥5,000.00');
  assert.equal(await orders.count(), 4);
  const addedQuantity = sku('812003-02').locator('input');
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
  await sku('812003-02').locator('.cashier-member-copy').dragTo(dropZone);
  await expectTotal('¥2,820.00');
  assert.equal(await sku('812003-02').count(), 0);
  assert.equal(await sku('812003-01').count(), 1);

  await type('成品');
  assert.equal(await searchInput.inputValue(), '');
  assert.equal(await groups.count(), 0);
  assert.equal(await page.locator('.cashier-product-card').count(), 3);
  await card('812003').locator('img').dragTo(selectedZone);
  await expectTotal('¥2,820.00');
  await button('云白岩板餐桌').click();
  await page.getByRole('heading', { name: '选择规格', exact: true }).waitFor();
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
  assert.equal(await page.locator('.ds-pull[draggable="true"]').count(), 3);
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
  await expectTotal('¥64.00');
  assert.equal(await orders.count(), 1);

  await type('服务');
  assert.equal(await card('630021').count(), 0);
  assert.equal(await page.locator('.cashier-product-card').count(), 2);
  await searchInput.fill('云白岩板');
  await button('查询').click();
  await specCard('812003-03').waitFor();
  assert.equal(await groups.count(), 2);
  assert.equal(await pairingButton('812003-03').count(), 0);
  await specCard('812003-03').press('Enter');
  await expectTotal('¥2,254.00');
  await pairingButton('812003-03').click();
  await pairingResults.getByText('已选 云白岩板餐桌 · 1.6 m / 浅灰', { exact: true }).waitFor();
  await specCard('720042-01').dragTo(selectedZone);
  await expectTotal('¥2,282.00');
  assert.equal(await sku('720042-01').count(), 1);
  assert.equal(await pairingResults.locator('[data-product="720042"]').count(), 0);
  await specCard('630012-01').dragTo(selectedZone);
  await expectTotal('¥2,362.00');
  await pairingResults.waitFor({ state: 'hidden' });
  assert.equal(await pairingButton('812003-03').count(), 0);
  assert.equal(await searchInput.inputValue(), '云白岩板');
  await sku('630012-01').locator('.ds-pull').dragTo(dropZone);
  await expectTotal('¥2,282.00');
  await sku('720042-01').locator('.ds-pull').dragTo(dropZone);
  await expectTotal('¥2,254.00');
  await pairingButton('812003-03').waitFor();
  console.log('订单规格触发搭配入口，直接拖入补选项，补齐后恢复查询');

  await searchInput.fill('黄铜');
  await page.getByText('810032', { exact: true }).click();
  assert.equal(await searchInput.inputValue(), '黄铜拉手');
  await specCard('810032-01').waitFor();
  assert.equal(await groups.count(), 1);
  await expectTotal('¥2,254.00');

  await type('配件');
  assert.equal(await card('720041').count(), 0);
  assert.equal(await card('720045').count(), 0);
  await page.getByPlaceholder('请选择门店分类').click();
  await page.locator('.t-tree').getByText('拉手', { exact: true }).click();
  await card('810032').waitFor();
  assert.equal(await page.locator('.cashier-product-card').count(), 1);
  await type('成品');
  assert.equal(await page.locator('.cashier-product-card').count(), 3);
  assert.equal(await page.getByRole('radio', { name: '套装', exact: true }).count(), 0);

  await searchInput.fill('720041');
  await button('查询').click();
  await page.getByText('未找到可售商品', { exact: true }).waitFor();
  assert.equal(await groups.count(), 0);
  await button('重置').click();
  await page.getByText('搜索后可直接拖入规格', { exact: true }).waitFor();
  await expectTotal('¥2,254.00');
  console.log('按名称、ID、联想和分类查找，规格直接入空单并保留订单状态');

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
      '浏览补选去掉套装页签，实际加入的规格有搭配时显示行内入口',
      '搭配按示例套装成员关系筛出当前订单尚未加入的商品，可查看库存、单价并拖入具体规格',
      '关闭或补齐搭配后返回原查询，移除补选项后提示恢复',
      '搜索入口优先，名称/ID 与联想查询跨类型，搜索结果按商品分组并显示可售规格、库存和单价',
      '直接拖规格或按 Enter 加入，售罄规格不出现在搜索结果中，同规格累计数量',
      '订单单行集中展示名称、规格、单价、数量和小计，调整数量后同步更新小计和底部总价',
      '页签和分类切换到卡片补选，保留右侧已选规格、金额、拖回和订单核对',
      '1225 × 860、820 × 440 保持两栏和局部滚动，订单总价及核对可见，空态可直接搜索',
      '退出、浮层关闭顺序及离线无网络请求和页面错误',
    ],
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
