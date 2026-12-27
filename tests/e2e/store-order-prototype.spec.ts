import { createHash } from 'node:crypto';
import { productWarehouseUrl } from './product-test-navigation';
import { test, expect, type Page } from '@playwright/test';
import { installAdminApiMocks } from './admin-api-mocks';
import { installPaymentNameMocks } from './store-payment-name-mocks';
import { installSalesOrdersMock, salesOrderFixture, salesOrdersApi, salesOrdersPage, salesOrderStatuses } from './store-sales-order-mocks';
async function setup(page: Page, audience = 'store', permissions = ['all']) {
  await installAdminApiMocks(page);
  await installPaymentNameMocks(page);
  await page.route(/\/api\/open\/media\/(spec|main)$/, route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16"/></svg>',
  }));
  await page.route('**/api/open/store-cache-exits', (route) => route.fulfill({ json: { code: 0, data: [] } }));
  await page.route('**/api/admin/auth/contexts', (route) =>
    route.fulfill({
      json: {
        code: 0,
        message: 'success',
        data:
          audience === 'store'
            ? [{ identityId: 7, tenantId: 1, storeId: 2, identityType: 'store_admin', clientCode: 'admin' }]
            : [],
      },
    }),
  );
  await page.addInitScript(
    ({ audience, permissions }) => {
      localStorage.setItem('zdm-admin-token', 'prototype-test-token');
      localStorage.setItem(
        'zdm-admin-user',
        JSON.stringify({
          id: 7,
          identityId: 7,
          name: '原型导购',
          phone: '13800000000',
          clientCode: audience === 'supply-chain' ? 'supply-chain' : 'admin',
          roles: [],
          permissions,
          dataPermission: 'all',
          tenantId: audience === 'admin' ? undefined : 1,
          storeId: audience === 'admin' || audience === 'supply-chain' ? undefined : 2,
          storeType: audience === 'supplier' ? 'slabSupplier' : 'cityPartner',
          storeName: '原型门店',
        }),
      );
    },
    { audience, permissions },
  );
}

const legacyCacheKey = 'zdm-order-prototype-v1:1:2:7:7';
const salesPage = productWarehouseUrl('/store/order-management/sales');
const prototypePage = productWarehouseUrl('/store/order-management/fulfillment');

test('sales orders list is empty with an old prototype cache and never shows demo data on API failure', async ({ page }) => {
  await page.setViewportSize({ width: 1184, height: 860 });
  await setup(page);
  const legacy = '{"version":1,"context":{"tenantId":1,"storeId":2,"identityId":7,"accountId":7},"orders":[{"id":"XS-DEMO-001","customerName":"旧演示客户"}]}';
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: legacyCacheKey, value: legacy });
  let fail = false;
  const writes: string[] = [];
  await page.route(salesOrdersApi, (route) => {
    if (route.request().method() !== 'GET') writes.push(route.request().method());
    if (fail) return route.fulfill({ status: 500, json: { code: 500, message: '订单查询暂不可用' } });
    return route.fulfill({ json: { code: 0, data: salesOrdersPage([], new URL(route.request().url()).searchParams) } });
  });
  await page.goto(salesPage);
  for (const label of ['全部', '待确认', '已确认', '已发货', '已完成', '已取消'])
    await expect(page.locator('.t-tabs__nav-item').filter({ hasText: new RegExp('^' + label + '（0）$') })).toBeVisible();
  const queryCard = page.locator('.sales-order-filter-card');
  const results = page.locator('.sales-order-list > .zdm-official-list-page');
  const emptyRow = results.locator('.t-table__empty-row');
  const emptyOrderList = emptyRow.getByText('暂无订单', { exact: true });
  await expect(emptyOrderList).toBeVisible();
  await expect(emptyRow.locator('.t-empty__image svg')).toBeVisible();
  await expect(emptyRow.locator('.t-empty__image')).toHaveCSS('font-size', '64px');
  await expect(emptyRow).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(queryCard.getByText('暂无订单', { exact: true })).toHaveCount(0);
  await expect.poll(async () => {
    const [queryBox, resultBox] = await Promise.all([queryCard.boundingBox(), results.boundingBox()]);
    return queryBox && resultBox ? resultBox.y - (queryBox.y + queryBox.height) : 0;
  }).toBeGreaterThan(0);
  await expect(page.getByText(/旧演示客户|XS-DEMO|示例订单/)).toHaveCount(0);
  await expect(page.locator('.order-card, .zdm-admin-pagination')).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), legacyCacheKey)).toBe(legacy);

  fail = true;
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect(page.getByText('订单查询暂不可用', { exact: true })).toBeVisible();
  await expect(page.getByText('暂无订单', { exact: true })).toHaveCount(0);
  await expect(page.locator('.order-card')).toHaveCount(0);
  fail = false;
  await page.getByText('重试', { exact: true }).click();
  await expect(emptyOrderList).toBeVisible();
  expect(writes).toEqual([]);
});

test('sales cashier stays below the top navigation and docks at the right edge', async ({ page }) => {
  await page.setViewportSize({ width: 1184, height: 860 });
  await setup(page);
  await installSalesOrdersMock(page, []);
  const writes: string[] = [];
  page.on('request', (request) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) writes.push(request.method());
  });
  await page.goto(salesPage);

  const dock = page.locator('.cashier-dock');
  const cashier = page.getByRole('button', { name: '收银台', exact: true });
  const label = cashier.locator('.mascot-lockup__label');
  const icon = cashier.locator('.mascot-lockup__icon');
  const nav = page.locator('header.top-nav');
  const visibleWidth = () => dock.evaluate((element) => {
    const frame = element.parentElement!.getBoundingClientRect();
    return frame.right - element.getBoundingClientRect().left;
  });

  await expect(cashier).toBeVisible();
  await expect(dock).toHaveAttribute('data-state', 'collapsed');
  await expect(label).toHaveCSS('opacity', '0');
  await expect.poll(visibleWidth).toBeCloseTo(64, 0);
  await icon.hover();
  await expect(dock).toHaveAttribute('data-state', 'expanded');
  await expect(label).toHaveCSS('opacity', '1');
  await expect(cashier).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect.poll(visibleWidth).toBeCloseTo(128, 0);

  const navBottom = await nav.evaluate((element) => element.getBoundingClientRect().bottom);
  await page.mouse.down();
  await page.mouse.move(460, 1, { steps: 8 });
  await expect(dock).toHaveAttribute('data-state', 'dragging');
  const duringDrag = await dock.boundingBox();
  expect(duringDrag!.x).toBeLessThan(460);
  expect(duringDrag!.y).toBeCloseTo(navBottom + 8, 0);
  await page.mouse.up();
  await expect(dock).toHaveAttribute('data-state', 'collapsed');
  await expect.poll(visibleWidth).toBeCloseTo(64, 0);
  await expect.poll(async () => (await dock.boundingBox())?.y).toBeCloseTo(navBottom + 8, 0);

  await page.setViewportSize({ width: 1024, height: 560 });
  await expect.poll(visibleWidth).toBeCloseTo(64, 0);
  const resizedNavBottom = await nav.evaluate((element) => element.getBoundingClientRect().bottom);
  await expect.poll(async () => (await dock.boundingBox())?.y).toBeGreaterThanOrEqual(resizedNavBottom);

  const writesBeforeClick = [...writes];
  await icon.click();
  await expect(page.locator('.cashier')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.cashier')).toHaveCount(0);
  expect(writes).toEqual(writesBeforeClick);
});

test('cashier fills the viewport, aligns its header and restores a borderless dock', async ({ page }) => {
  await setup(page);
  await installSalesOrdersMock(page, []);
  await page.goto(salesPage);
  const dock = page.locator('.cashier-dock__button');
  const icon = dock.locator('.mascot-lockup__icon');
  await icon.click();
  const workspace = page.locator('.cashier');
  const header = workspace.locator('.cashier-header');
  const exit = header.getByRole('button', { name: '退出（或按ESC键）' });
  await expect(exit).toBeVisible();
  for (const [width, height] of [[1505, 860], [1184, 860], [1024, 560]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => (await workspace.boundingBox())!.height).toBeGreaterThanOrEqual(height - 2);
    const bar = (await header.boundingBox())!;
    expect(bar.y).toBeLessThanOrEqual(1);
    for (const item of [header.getByRole('heading', { name: '收银台' }), exit]) {
      const box = (await item.boundingBox())!;
      expect(Math.abs(box.y + box.height / 2 - (bar.y + bar.height / 2))).toBeLessThanOrEqual(1);
    }
    await expect(workspace.getByPlaceholder('请输入商品名称/ID/服务')).toBeInViewport({ ratio: 1 });
    await expect(workspace.getByText('已选商品', { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(workspace.locator('[data-order-total]')).toBeInViewport({ ratio: 1 });
    await expect(workspace.getByRole('button', { name: '下单', exact: true })).toBeInViewport({ ratio: 1 });
  }
  await expect(header.locator('img')).toHaveAttribute('src', (await icon.getAttribute('src'))!);
  await page.keyboard.press('Escape');
  await expect(dock).toBeFocused();
  await expect(dock).toHaveCSS('outline-style', 'none');
  await expect(dock).toHaveCSS('border-color', 'rgba(0, 0, 0, 0)');
  await expect(dock).toHaveCSS('box-shadow', 'none');
  await page.keyboard.press('Enter');
  await exit.click();
  await expect(dock).toBeFocused();
  await expect(dock).toHaveCSS('outline-style', 'none');
});

test('cashier exits to the existing list, starts empty and clears the workspace only after a successful order', async ({ page }) => {
  await setup(page, 'store', ['store.order-management.sales.pending.view', 'store.order-management.sales.pending.create']);
  const catalogItem = {
    id: 'finished:812003', displayId: '812003', kind: '成品现货', name: '收银测试餐桌',
    category: '餐桌', imageUrl: null, specs: [
      { id: 'finished:812003:911', values: ['1.4 m / 云白'], cents: 198000, stock: 2, specImageUrl: '/api/open/media/spec' },
      { id: 'finished:812003:912', values: ['本店保留规格'], cents: 125000, stock: 0 },
    ],
  };
  const pairing = {
    ...catalogItem, id: 'accessory:812004', displayId: '812004', kind: '配件', name: '餐桌配件',
    specs: [{ id: 'accessory:812004:913', values: ['套装保留规格'], cents: null, stock: 0 }],
  };
  await page.route('**/api/store/sales-orders/cashier/catalog?**', route =>
    route.fulfill({ json: { code: 0, data: { products: [catalogItem], pairings: [pairing] } } }));
  await page.route('**/api/store/sales-orders/cashier/owners?**', route => {
    expect(new URL(route.request().url()).searchParams.get('context')).toBe('1:2:7');
    return route.fulfill({ json: { code: 0, data: [{ id: '7', name: '原型导购' }, { id: '13', name: '同店员工' }] } });
  });
  await page.route('**/api/store/sales-orders/cashier/check', route => {
    expect(route.request().postDataJSON().lines).toEqual([
      { product: catalogItem.id, spec: catalogItem.specs[0].id, cents: 198000, quantity: 1,
        shown: { name: catalogItem.name, specification: '1.4 m / 云白', imageUrl: null, specImageUrl: '/api/open/media/spec' } },
    ]);
    return route.fulfill({ json: { code: 0, data: {} } });
  });
  const submitted: Array<{ requestId: string }> = [];
  const created = salesOrderFixture(99, { customerName: null, total: 1980 });
  await page.route(salesOrdersApi, route => {
    if (route.request().method() === 'POST') {
      submitted.push(route.request().postDataJSON());
      return submitted.length === 1
        ? route.fulfill({ status: 500, json: { code: 500, message: '订单暂时未能保存' } })
        : route.fulfill({ json: { code: 0, data: { id: created.id, number: created.number } } });
    }
    const orders = submitted.length > 1 ? [created] : [];
    return route.fulfill({ json: { code: 0, data: salesOrdersPage(orders, new URL(route.request().url()).searchParams) } });
  });
  await page.goto(salesPage);
  const entry = page.getByRole('button', { name: '收银台', exact: true });
  const cashier = page.locator('.cashier');
  const exit = cashier.getByRole('button', { name: '退出（或按ESC键）' });
  const query = cashier.getByPlaceholder('请输入商品名称/ID/服务');
  const addTable = async () => {
    await query.fill('收银测试餐桌');
    await query.press('Enter');
    await cashier.locator('.catalog-result__product').click();
    for (const name of ['本店保留规格', '套装保留规格']) {
      const retained = cashier.locator('.spec-card').filter({ hasText: name });
      await expect(retained).toBeVisible();
      await expect(retained).toHaveAttribute('draggable', 'false');
      await expect(retained).toHaveAttribute('aria-disabled', 'true');
      await retained.dispatchEvent('keydown', { key: 'Enter' });
    }
    await expect(cashier.locator('[data-order-count]')).toContainText('0 项');
    await expect(cashier.getByRole('button', { name: /复制商品 ID/ })).toHaveCount(0);
    await expect(cashier.locator('.spec-card img')).toHaveCount(1);
    await expect(cashier.locator('.spec-card img')).toHaveAttribute('src', '/api/open/media/spec');
    await cashier.locator('.spec-card').first().press('Enter');
    await expect(cashier.locator('[data-order-line] img')).toHaveAttribute('src', '/api/open/media/spec');
    await expect(cashier.locator('[data-order-count]')).toContainText('1 项');
  };

  await entry.click();
  await expect(cashier).toBeVisible();
  await expect(query).toHaveValue('');
  await addTable();
  await exit.click();
  await expect(cashier).toHaveCount(0);
  await expect(entry).toBeFocused();

  await entry.click();
  await expect(query).toHaveValue('');
  await expect(cashier.locator('[data-order-count]')).toContainText('0 项');
  await addTable();
  const checks: string[] = [];
  await page.route('**/api/store/sales-orders/cashier/customer', route => {
    const data = route.request().postDataJSON();
    expect(data.context).toBe('1:2:7');
    expect(data.ownerAccountId).toBe('13');
    checks.push(data.phone);
    return route.fulfill({ json: { code: 0, data: data.phone === '123'
      ? { found: true, name: '', purchases: 0 }
      : { found: true, name: '王女士', purchases: 3 } } });
  });
  await expect(cashier.getByText('订单备注')).toHaveCount(0);
  await expect(cashier.getByText('订单负责人')).toHaveCount(0);
  const review = cashier.locator('.cashier-checkout');
  const orderButton = cashier.getByRole('button', { name: '下单', exact: true });
  await orderButton.click();
  await expect(review.locator('.goods img')).toHaveAttribute('src', '/api/open/media/spec');
  const owner = review.locator('.checkout-owner .t-input__inner');
  await expect(owner).toHaveValue('原型导购');
  await expect(review.getByRole('checkbox')).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(cashier).toHaveCount(0);
  await expect(entry).toBeFocused();
  expect(submitted).toHaveLength(0);
  await entry.click();
  await expect(cashier.locator('[data-order-count]')).toContainText('0 项');
  await addTable();
  await cashier.getByRole('button', { name: '定制', exact: true }).click();
  await orderButton.click();
  await expect(review.locator('.goods')).toContainText('定制');
  await owner.click();
  const options = page.locator('.t-select-option:visible');
  await expect(options).toHaveText(['原型导购', '同店员工']);
  await page.keyboard.press('Escape');
  await expect(owner).toHaveValue('原型导购');
  await owner.click();
  await options.filter({ hasText: '同店员工' }).click();
  await expect(options).toHaveCount(0);
  await expect(owner).toHaveValue('同店员工');
  const phone = review.locator('.buyer').getByPlaceholder('请输入联系电话');
  const detect = review.getByRole('button', { name: '检测客户及购买次数' });
  await phone.fill('123');
  await detect.click();
  await expect(review.getByText('新客')).toBeVisible();
  await expect(review.getByPlaceholder('未在客户管理模块维护姓名')).toBeVisible();
  await phone.fill('13800008888');
  await expect(review.getByText('新客')).toBeHidden();
  const buyer = review.locator('.buyer').getByPlaceholder('请输入姓名');
  await expect(buyer).toHaveValue('');
  expect(checks).toEqual(['123']);
  await detect.click();
  await expect(buyer).toHaveValue('王女士');
  await expect(review.getByText('已购买3次')).toBeVisible();
  await review.getByText('同下单人').click();
  await expect(review.locator('.receiver').getByPlaceholder('请输入姓名')).toHaveValue('王女士');
  await expect(review.locator('.receiver').getByPlaceholder('请输入联系电话')).toHaveValue('13800008888');
  const confirm = review.getByRole('button', { name: '确认下单', exact: true });
  await confirm.click();
  await expect(review.getByText('请选择收货地址', { exact: true })).toBeVisible();
  const picker = review.locator('.address-region input');
  await picker.click();
  for (const [i, label] of ['广东省', '佛山市', '顺德区'].entries()) {
    await page.locator('.t-cascader__menu:visible').nth(i).getByText(label, { exact: true }).click();
  }
  await expect(review.getByPlaceholder('请输入街道、小区和门牌号')).toBeFocused();
  await review.getByPlaceholder('请输入街道、小区和门牌号').fill('北滘镇8号');
  await review.getByPlaceholder('请输入备注', { exact: true }).fill('请提前联系');
  await review.getByText('返回选品').click();
  await expect(review).toBeHidden();
  await orderButton.click();
  await expect(review.getByPlaceholder('请输入备注')).toHaveValue('请提前联系');
  expect(submitted).toHaveLength(0);
  await confirm.click();
  await expect(review).toBeVisible();
  await expect(page.getByText(/订单暂时未能保存/)).toBeVisible();
  await confirm.click();
  await expect(review).toBeHidden();
  await expect(page.getByText('订单创建成功', { exact: true })).toBeVisible();
  await expect(query).toHaveValue('');
  await expect(cashier.locator('[data-order-count]')).toContainText('0 项');
  await expect(review).toHaveCount(0);
  expect(submitted[0]).toMatchObject({
    context: '1:2:7', ownerAccountId: '13', note: '请提前联系',
    contact: { name: '王女士', phone: '13800008888', recipientName: '王女士', recipientPhone: '13800008888',
      regionCode: '440606', region: '广东省佛山市顺德区', detail: '北滘镇8号' },
    lines: [{ product: 'finished:812003', spec: 'finished:812003:911', cents: 198000, quantity: 1, customized: true }],
  });
  expect(submitted).toHaveLength(2);
  expect(submitted[1]).toEqual(submitted[0]);
  await query.blur();
  await page.keyboard.press('Escape');
  await expect(cashier).toHaveCount(0);
  await expect(page.getByText(created.number, { exact: true })).toBeVisible();
});

test('cashier accepts in-stock store-retained specifications from search and pairings', async ({ page }) => {
  await setup(page, 'store', ['store.order-management.sales.pending.view', 'store.order-management.sales.pending.create']);
  await installSalesOrdersMock(page, []);
  const product = {
    id: 'finished:812003', displayId: '812003', kind: '成品现货', name: '双盆浴室柜', imageUrl: null,
    specs: [{ id: 'finished:812003:912', values: ['本店保留双盆'], cents: 1960000, stock: 4 }],
  };
  const pairing = {
    id: 'accessory:812004', displayId: '812004', kind: '配件', name: '浴室柜配件', imageUrl: null,
    specs: [{ id: 'accessory:812004:913', values: ['本店保留配件'], cents: 12000, stock: 1 }],
  };
  await page.route('**/api/store/sales-orders/cashier/catalog?**', route =>
    route.fulfill({ json: { code: 0, data: { products: [product], pairings: [pairing] } } }));
  await page.goto(salesPage);
  await page.getByRole('button', { name: '收银台', exact: true }).click();
  const cashier = page.locator('.cashier');
  const query = cashier.getByPlaceholder('请输入商品名称/ID/服务');
  await query.fill('双盆浴室柜');
  await query.press('Enter');
  await cashier.locator('.catalog-result__product').click();
  for (const spec of [...product.specs, ...pairing.specs]) {
    const card = cashier.locator(`[data-catalog-spec="${spec.id}"]`);
    await expect(card).toHaveAttribute('draggable', 'true');
    await expect(card).not.toContainText('不可售');
    await card.press('Enter');
    await expect(cashier.locator(`[data-order-spec="${spec.id}"]`)).toContainText(spec.values[0]);
  }
  await expect(cashier.locator('[data-order-count]')).toContainText('2 项');
  await expect(cashier.locator('[data-order-total]')).toContainText('19,720.00');
});

test('cashier keeps stock visible and separates the oversell warning from a missing SKU', async ({ page }) => {
  await setup(page, 'store', ['store.order-management.sales.pending.view', 'store.order-management.sales.pending.create']);
  await installSalesOrdersMock(page, []);
  const product = {
    id: 'finished:81', displayId: '81', kind: '成品现货', name: '浴室柜', imageUrl: null,
    specs: [
      { id: 'finished:81:1', values: ['左盆'], cents: 1100, stock: 0, allowOversell: false },
      { id: 'finished:81:2', values: ['中盆'], cents: 1200, stock: 2, allowOversell: false },
      { id: 'finished:81:3', values: ['右盆'], cents: 1300, stock: 3, allowOversell: true },
    ],
  };
  const pairing = {
    id: 'accessory:82', displayId: '82', kind: '配件', name: '挂镜', imageUrl: null,
    specs: [{ id: 'accessory:82:4', values: ['铜色'], cents: 300, stock: 0, allowOversell: true }],
  };
  await page.route('**/api/store/sales-orders/cashier/catalog?**', route =>
    route.fulfill({ json: { code: 0, data: { products: [product], pairings: [pairing] } } }));
  await page.route('**/api/store/sales-orders/cashier/owners?**', route =>
    route.fulfill({ json: { code: 0, data: [{ id: '7', name: '原型导购' }] } }));
  await page.route('**/api/store/sales-orders/cashier/check', route => {
    expect(route.request().postDataJSON().lines.map((line: { quantity: number }) => line.quantity)).toEqual([2, 4, 1]);
    return route.fulfill({ json: { code: 0, data: {} } });
  });
  await page.goto(salesPage);
  await page.getByRole('button', { name: '收银台', exact: true }).click();
  const cashier = page.locator('.cashier');
  const query = cashier.getByPlaceholder('请输入商品名称/ID/服务');
  await query.fill('浴室柜');
  await query.press('Enter');
  await cashier.locator('.catalog-result__product').click();
  const card = (id: string) => cashier.locator(`[data-catalog-spec="${id}"]`);
  const row = (id: string) => cashier.locator(`[data-order-spec="${id}"]`);
  const disabled = card('finished:81:1');
  await expect(disabled).toContainText('不可售');
  await expect(disabled).toHaveAttribute('draggable', 'false');
  await disabled.dispatchEvent('keydown', { key: 'Enter' });
  await expect(row('finished:81:1')).toHaveCount(0);
  await card('finished:81:2').press('Enter');
  const limited = row('finished:81:2');
  await limited.locator('input').press('ArrowUp');
  await expect(limited.locator('input')).toBeDisabled();
  await expect(limited.getByRole('status')).toHaveText('已达可售数');
  await limited.locator('.stock-hint__trigger').hover();
  await expect(page.getByText('该商品不允许超卖', { exact: true })).toBeVisible();
  await card('finished:81:3').press('Enter');
  const allowed = row('finished:81:3');
  const quantity = allowed.locator('input');
  await expect(quantity).toHaveValue('1');
  await expect(allowed.locator('.stock-suffix')).toHaveText('/3');
  await expect(allowed.getByRole('status')).toHaveCount(0);
  await quantity.fill('3');
  await quantity.press('Enter');
  await expect(allowed.getByRole('status')).toHaveText('已达可售数');
  await expect(quantity).toBeEnabled();
  await quantity.press('ArrowUp');
  await expect(allowed.getByRole('status')).toHaveText('已超可售数');
  await allowed.locator('.stock-hint__trigger').hover();
  await expect(page.getByText('该商品允许超卖，但超出部分需要供应链采购，可能影响发货时效，请与客户确认后下单！')).toBeVisible();
  await expect(card('accessory:82:4')).toContainText('缺货');
  await card('accessory:82:4').press('Enter');
  const missing = row('accessory:82:4');
  await expect(missing.locator('.stock-suffix')).toHaveText('/0');
  await expect(missing.getByRole('status')).toHaveText('缺货');
  await missing.locator('.stock-hint__trigger').hover();
  await expect(page.getByText('该商品允许超卖，但目前无货，供应链正在抓紧采购，可能影响发货时效，请与客户确认后下单！')).toBeVisible();
  await cashier.getByRole('button', { name: '下单', exact: true }).click();
  await expect(cashier.locator('.cashier-checkout')).toBeVisible();
});

test('cashier defaults an empty purchase quantity to one only on blur', async ({ page }) => {
  await setup(page, 'store', ['store.order-management.sales.pending.view', 'store.order-management.sales.pending.create']);
  await installSalesOrdersMock(page, []);
  const product = {
    id: 'finished:81', displayId: '81', kind: '成品现货', name: '浴室柜', imageUrl: null,
    specs: [{ id: 'finished:81:1', values: ['左盆'], cents: 1300, stock: 1, allowOversell: true }],
  };
  await page.route('**/api/store/sales-orders/cashier/catalog?**', route =>
    route.fulfill({ json: { code: 0, data: { products: [product], pairings: [] } } }));
  await page.route('**/api/store/sales-orders/cashier/owners?**', route =>
    route.fulfill({ json: { code: 0, data: [{ id: '7', name: '原型导购' }] } }));
  await page.route('**/api/store/sales-orders/cashier/check', route => {
    expect(route.request().postDataJSON().lines[0].quantity).toBe(1);
    return route.fulfill({ json: { code: 0, data: {} } });
  });
  await page.goto(salesPage);
  await page.getByRole('button', { name: '收银台', exact: true }).click();
  const cashier = page.locator('.cashier');
  const query = cashier.getByPlaceholder('请输入商品名称/ID/服务');
  await query.fill('浴室柜');
  await query.press('Enter');
  await cashier.locator('[data-catalog-spec="finished:81:1"]').press('Enter');
  const row = cashier.locator('[data-order-spec="finished:81:1"]');
  const quantity = row.locator('input');
  await quantity.fill('');
  await expect(quantity).toHaveValue('');
  await expect(quantity).toHaveAttribute('placeholder', '数量');
  await expect(row.locator('.stock-suffix')).toHaveText('/1');
  await quantity.press('Tab');
  await expect(quantity).toHaveValue('1');
  await quantity.fill('');
  await quantity.fill('2');
  await quantity.blur();
  await expect(quantity).toHaveValue('2');
  await expect(row.getByRole('status')).toHaveText('已超可售数');
  await quantity.fill('');
  await expect(quantity).toHaveValue('');
  await expect(row.locator('[data-line-total]')).toContainText('26.00');
  await query.click();
  await expect(quantity).toHaveValue('1');
  await expect(row.locator('.stock-suffix')).toHaveText('/1');
  await expect(row.getByRole('status')).toHaveText('已达可售数');
  await expect(row.locator('[data-line-total]')).toContainText('13.00');
  await expect(cashier.locator('[data-order-total]')).toContainText('13.00');
  await expect(cashier.getByText('数量合计 1', { exact: true })).toBeVisible();
  await quantity.fill('2');
  await quantity.fill('');
  await cashier.getByRole('button', { name: '下单', exact: true }).click();
  await expect(cashier.locator('.cashier-checkout')).toBeVisible();
});

test('sales order viewers without the create permission have no cashier entry', async ({ page }) => {
  await setup(page, 'store', ['store.order-management.sales.pending.view']);
  await installSalesOrdersMock(page, []);
  await page.goto(salesPage);
  await expect(page.getByText('待确认（0）', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '收银台', exact: true })).toHaveCount(0);
});

test('copy fills checkout without the note, exits safely and creates a fresh order by POST', async ({ page }) => {
  await setup(page, 'store', ['store.order-management.sales.cancelled.view',
    'store.order-management.sales.cancelled.copy', 'store.order-management.sales.pending.create']);
  const original = salesOrderFixture(1, { status: 'cancelled' });
  await installSalesOrdersMock(page, [original], ['cancelled']);
  const contact = {
    name: '张三', phone: '13800000001', recipientName: '李四', recipientPhone: '13800000002',
    regionCode: '440606', region: '广东省佛山市顺德区', detail: '北滘镇8号',
  };
  const data = {
    id: original.id, number: original.number, ownerAccountId: '8', ownerName: original.ownerName, version: 'v1',
    contact, note: '原单备注不带入', lines: [
      { lineId: '91', product: 'finished:22', spec: 'finished:22:33', imageUrl: null, manualEntry: false,
        name: '原单商品', specification: '白色', quantity: 2, cents: 5200, customized: true },
      { lineId: '92', product: null, spec: null, imageUrl: null, manualEntry: true,
        name: '手工商品', specification: '红色', quantity: 1, cents: 600, customized: false },
    ],
  };
  await page.route('**/api/store/sales-orders/1/copy?**', route => route.fulfill({ json: { code: 0, data } }));
  await page.route('**/api/store/sales-orders/cashier/owners?**', route =>
    route.fulfill({ json: { code: 0, data: [{ id: '8', name: original.ownerName }] } }));
  const writes = trackSalesOrderWrites(page);
  const shown = { name: '原单商品', specification: '白色', imageUrl: null, specImageUrl: null };
  const checkPath = '/api/store/sales-orders/cashier/check';
  await page.route('**' + checkPath, route => {
    expect(route.request().postDataJSON().lines).toEqual([
      { product: 'finished:22', spec: 'finished:22:33', quantity: 2, cents: 5200, shown },
    ]);
    return route.fulfill({ json: { code: 0, data: {} } });
  });
  const submissions: unknown[] = [];
  await page.route(salesOrdersApi, route => {
    if (route.request().method() !== 'POST') return route.fallback();
    submissions.push(route.request().postDataJSON());
    return route.fulfill({ json: { code: 0, data: { id: '2', number: 'XSNEW' } } });
  });
  await page.goto(salesPage);
  const cashier = page.locator('.cashier');
  const review = cashier.locator('.cashier-checkout');
  async function openCopy() {
    await page.locator('.order-card header').getByRole('button', { name: '操作' }).click();
    await page.locator('.t-dropdown__item:visible').filter({ hasText: '复制开单' }).click();
    await expect(cashier.locator('.cashier-header')).toContainText('复制开单');
    await expect(cashier.locator('[data-order-total]')).toContainText('110.00');
    await cashier.getByRole('button', { name: '下单', exact: true }).click();
    await expect(review.locator('.checkout-owner .t-input__inner')).toHaveValue(original.ownerName);
    await expect(review.getByPlaceholder('请输入备注')).toHaveValue('');
    await expect(review.locator('.buyer input').first()).toHaveValue(contact.phone);
    await expect(review.locator('.receiver input').last()).toHaveValue(contact.recipientPhone);
  }
  await openCopy();
  await review.getByPlaceholder('请输入备注').fill('放弃的备注');
  await cashier.getByRole('button', { name: '退出（或按ESC键）' }).click();
  await expect(cashier).toHaveCount(0);
  expect(writes.map(url => new URL(url).pathname)).toEqual([checkPath]);
  await openCopy();
  await review.getByRole('button', { name: '确认下单' }).click();
  await expect(cashier.locator('[data-order-count]')).toContainText('0 项');
  await expect(cashier.locator('.cashier-header')).not.toContainText('复制开单');
  expect(writes.map(url => new URL(url).pathname)).toEqual([checkPath, checkPath, '/api/store/sales-orders']);
  expect(submissions).toEqual([{
    context: '1:2:7', requestId: expect.any(String), copyFrom: '1', ownerAccountId: '8', note: '', contact,
    lines: [
      { product: 'finished:22', spec: 'finished:22:33', quantity: 2, cents: 5200, customized: true, shown },
      { copiedLineId: '92', name: '手工商品', specification: '红色', quantity: 1, cents: 600, customized: false },
    ],
  }]);
});

test('cashier dims the whole unavailable row but keeps its reason and pending updates clear', async ({ page }) => {
  await setup(page);
  const original = salesOrderFixture(1);
  await installSalesOrdersMock(page, [original]);
  const states = [
    { reason: '该商品已放入仓库', deleted: false },
    { reason: '服务已停用', deleted: false },
    { reason: '该商品已放入回收站', deleted: true },
    { reason: '该商品已彻底删除', deleted: true },
    { reason: '该规格已删除', deleted: true },
    { reason: '服务已删除', deleted: true },
    { reason: '商品名称、价格有更新', deleted: false, update: { reason: '商品名称、价格有更新' } },
  ];
  const lines = states.map(({ reason }, i) => {
    const service = reason.startsWith('服务');
    const product = (service ? 'service:' : 'finished:') + (i + 1);
    return { lineId: String(i + 1), product, spec: service ? product : product + ':1', imageUrl: '/api/open/media/main',
      manualEntry: false, name: '测试' + i, specification: service ? '单次服务' : '白色', quantity: 1, cents: 5200 };
  });
  await page.route('**/api/store/sales-orders/1/copy?**', route => route.fulfill({ json: { code: 0, data: {
    id: original.id, number: original.number, version: 'v1', ownerAccountId: '', ownerName: '', contact: {}, note: '', lines,
  } } }));
  await page.route('**/api/store/sales-orders/cashier/check', route => route.fulfill({ json: {
    code: 0, data: Object.fromEntries(lines.map(({ spec }, i) => [spec, states[i]])),
  } }));
  await page.goto(salesPage);
  await page.locator('.order-card header').getByRole('button', { name: '操作' }).click();
  await page.locator('.t-dropdown__item:visible').filter({ hasText: '复制开单' }).click();
  const cashier = page.locator('.cashier');
  await cashier.getByRole('button', { name: '下单', exact: true }).click();
  for (const [i, state] of states.entries()) {
    const row = cashier.locator('[data-order-line]').nth(i);
    const reason = row.locator('.cashier-order-line__issue');
    await expect(reason).toContainText(state.reason);
    await expect(reason).toHaveCSS('opacity', '1');
    await expect(reason).toHaveCSS('filter', 'none');
    const product = row.locator('.cashier-order-line__product');
    const pricing = row.locator('.cashier-order-line__pricing');
    await expect(product.locator('img')).toBeVisible();
    await expect(pricing.locator('input')).toBeVisible();
    for (const area of [product, pricing]) {
      await expect(area).toHaveCSS('filter', state.update ? 'none' : 'grayscale(1)');
      await expect(area).toHaveCSS('opacity', state.update ? '1' : '0.45');
    }
    await expect(reason.getByRole('button', { name: '更新' })).toHaveCount(state.update ? 1 : 0);
  }
});

test('cashier checks all copied lines, permits partial stock correction and waits for explicit return', async ({ page }) => {
  await setup(page);
  const original = salesOrderFixture(1);
  await installSalesOrdersMock(page, [original]);
  const lines = ['浴室柜', '花洒', '镜柜'].map((name, i) => ({
    lineId: String(i + 1), product: 'finished:22', spec: 'finished:22:' + (i + 1), imageUrl: null,
    manualEntry: false, name, specification: '白色', quantity: i ? 1 : 5, cents: 5200, customized: i !== 2,
  }));
  const contact = {
    name: '张三', phone: '13800000001', recipientName: '李四', recipientPhone: '13800000002',
    regionCode: '440606', region: '广东省佛山市顺德区', detail: '北滘镇8号',
  };
  await page.route('**/api/store/sales-orders/1/copy?**', route => route.fulfill({ json: { code: 0, data: {
    id: original.id, number: original.number, version: 'v1', ownerAccountId: '', ownerName: '', contact, note: '', lines,
  } } }));
  await page.route('**/api/store/sales-orders/cashier/owners?**', route =>
    route.fulfill({ json: { code: 0, data: [{ id: '8', name: '同店员工' }] } }));
  let checks = 0;
  let submitted = 0;
  await page.route('**/api/store/sales-orders/cashier/check', route => {
    const selected = route.request().postDataJSON().lines;
    checks++;
    const reason = '商品名称、商品图片、价格有更新';
    const priceIssue = { reason, available: null, update: { reason, name: '新花洒', specification: '白色',
      cents: checks === 1 ? 6000 : 6200, imageUrl: '/api/open/media/main', specImageUrl: null, stock: 5 } };
    const issues = checks === 1 ? {
      'finished:22:1': { reason: '库存不足，当前库存仅 3 件', available: 3 },
      'finished:22:2': priceIssue,
      'finished:22:3': { reason: '该规格已删除', available: null, deleted: true },
    } : checks === 2 ? { 'finished:22:2': priceIssue }
      : checks === 4 ? { 'finished:22:1': { reason: '库存不足，当前库存仅 2 件', available: 2,
        update: { reason: '价格有更新', name: '浴室柜', specification: '白色', cents: 5000, stock: 2 } } }
        : checks === 5 ? { 'finished:22:1': { reason: '价格有更新', available: null,
          update: { reason: '价格有更新', name: '浴室柜', specification: '白色', cents: 5000, stock: 2 } } } : {};
    expect(selected.map((line: { quantity: number }) => line.quantity)).toEqual(
      checks === 1 ? [5, 1, 1] : checks === 2 ? [2] : checks <= 4 ? [3, 2] : checks === 5 ? [2] : [2, 2]);
    if (checks === 2) expect(selected[0].spec).toBe('finished:22:2');
    if (checks > 2 && checks !== 5) expect(selected[1]).toMatchObject({ cents: 6200, shown: { name: '新花洒', imageUrl: '/api/open/media/main' } });
    return route.fulfill({ json: { code: 0, data: issues } });
  });
  await page.route(salesOrdersApi, route => {
    if (route.request().method() !== 'POST') return route.fallback();
    submitted++;
    return route.fulfill({ status: 400, headers: { 'X-Zdm-Operation-Blocked': 'true' },
      json: { code: 400, message: '商品已不可售，请重新选择' } });
  });
  await page.goto(salesPage);
  await page.locator('.order-card header').getByRole('button', { name: '操作' }).click();
  await page.locator('.t-dropdown__item:visible').filter({ hasText: '复制开单' }).click();
  const cashier = page.locator('.cashier');
  const rows = cashier.locator('[data-order-line]');
  await expect(rows).toHaveCount(3);
  expect(checks).toBe(0);
  const order = cashier.getByRole('button', { name: '下单', exact: true });
  await order.click();
  await expect(rows.nth(0)).toContainText('库存不足，当前库存仅 3 件');
  await expect(page.getByText('商品信息有更新，请处理后再下单', { exact: true })).toHaveCount(1);
  await expect(cashier.locator('.cashier-order-footer .cashier-issue')).toHaveCount(0);
  await expect(rows.nth(1)).toContainText('商品名称、商品图片、价格有更新');
  await expect(rows.nth(1)).toContainText('52.00');
  await expect(rows.nth(1)).not.toHaveClass(/--unavailable/);
  await expect(rows.nth(2)).toHaveClass(/--unavailable/);
  await expect(rows.getByRole('button', { name: '移除' })).toHaveCount(0);
  await expect(rows.nth(2)).toContainText('该规格已删除');
  await expect(rows.nth(2).locator('input')).toBeDisabled();
  await rows.nth(1).locator('input').press('ArrowUp');
  await expect(rows.nth(1).locator('input')).toHaveValue('2');
  await expect(rows.first().getByRole('button', { name: '定制' })).toBeDisabled();
  await expect(order).toBeDisabled();
  const qty = rows.first().locator('input');
  await expect(qty).toHaveValue('5');
  await qty.press('ArrowDown');
  await expect(qty).toHaveValue('4');
  await expect(rows.first()).toContainText('库存不足');
  await qty.press('ArrowDown');
  await expect(qty).toHaveValue('3');
  await expect(rows.first()).not.toContainText('库存不足');
  await expect(order).toBeDisabled();
  await rows.nth(2).press('Delete');
  await rows.nth(1).getByRole('button', { name: '更新' }).click();
  await expect(rows.nth(1)).toContainText('新花洒');
  await expect(rows.nth(1).locator('img')).toHaveAttribute('src', '/api/open/media/main');
  await expect(rows.nth(1).locator('input')).toHaveValue('2');
  await expect(rows.nth(1).getByRole('button', { name: '定制' })).toHaveAttribute('aria-pressed', 'true');
  await expect(rows.nth(1).locator('[data-line-total]')).toContainText('124.00');
  await expect(cashier.locator('[data-order-total]')).toContainText('280.00');
  await order.click();
  const review = cashier.locator('.cashier-checkout');
  const owner = review.locator('.checkout-owner .t-input__inner');
  await expect(owner).toHaveValue('');
  await owner.click();
  await page.locator('.t-select-option:visible').filter({ hasText: '同店员工' }).click();
  await review.getByPlaceholder('请输入备注').fill('再次下单保留');
  await review.getByRole('button', { name: '确认下单' }).click();
  await expect(page.getByText('订单中的商品信息有更新，或存在不可售商品及服务，请返回收银台确认并处理。')).toBeVisible();
  const failure = page.locator('.t-dialog__position > .t-dialog').filter({ hasText: '下单失败' });
  await expect(failure).toBeVisible();
  // Measure the fixed overlay and dialog in the same CSS coordinate space, including on classic-scrollbar hosts.
  const offsets = await failure.evaluate(async element => {
    await Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished));
    const mask = element.closest('.t-dialog__ctx')!.querySelector(':scope > .t-dialog__mask')!;
    const viewport = document.createElement('div');
    viewport.style.cssText = 'position:fixed;inset:0;visibility:hidden;pointer-events:none';
    document.body.appendChild(viewport);
    const screen = viewport.getBoundingClientRect();
    viewport.remove();
    const overlay = mask.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return {
      mask: Math.max(...(['left', 'top', 'right', 'bottom'] as const).map(edge => Math.abs(screen[edge] - overlay[edge]))),
      horizontal: Math.abs(box.left + box.width / 2 - (overlay.left + overlay.width / 2)),
      vertical: Math.abs(box.top + box.height / 2 - (overlay.top + overlay.height / 2)),
    };
  });
  expect(offsets.mask).toBeLessThanOrEqual(1);
  expect(offsets.horizontal).toBeLessThanOrEqual(1);
  expect(offsets.vertical).toBeLessThanOrEqual(1);
  await expect(review).toBeVisible();
  expect(checks).toBe(3);
  await page.getByRole('button', { name: '返回收银台' }).click();
  await expect(rows.first()).toContainText('库存不足，当前库存仅 2 件');
  await expect(rows.first().getByRole('button', { name: '更新' })).toHaveCount(0);
  await qty.press('ArrowDown');
  await expect(rows.first()).toContainText('价格有更新');
  await expect(qty).toBeEnabled();
  await expect(order).toBeDisabled();
  await rows.first().getByRole('button', { name: '更新' }).click();
  await expect(cashier.locator('[data-order-total]')).toContainText('224.00');
  await order.click();
  await expect(owner).toHaveValue('同店员工');
  await expect(review.getByPlaceholder('请输入备注')).toHaveValue('再次下单保留');
  await expect(review.locator('.buyer input').first()).toHaveValue(contact.phone);
  await expect(review.locator('.receiver input').last()).toHaveValue(contact.recipientPhone);
  await expect(review.getByPlaceholder('请输入街道、小区和门牌号')).toHaveValue(contact.detail);
  await expect(review.locator('.goods')).toContainText('定制');
  expect(submitted).toBe(1);
});

function trackSalesOrderWrites(page: Page) {
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/store/sales-orders') && request.method() !== 'GET') writes.push(request.url());
  });
  return writes;
}

test('editing a pending order restores saved lines and checkout, exits without writing and saves only by PUT', async ({ page }) => {
  await setup(page);
  const original = salesOrderFixture(1);
  await installSalesOrdersMock(page, [original]);
  const contact = {
    name: '张三', phone: '13800000001', recipientName: '李四', recipientPhone: '13800000002',
    regionCode: '440606', region: '广东省佛山市顺德区', detail: '北滘镇8号',
  };
  const data = {
    id: original.id, number: original.number, ownerAccountId: '8', ownerName: original.ownerName, version: 'v1',
    contact, note: '预约配送', lines: [{
      lineId: '91', product: 'finished:22', spec: 'finished:22:33', imageUrl: null, manualEntry: false,
      name: '原单商品', specification: '白色', quantity: 2, cents: 5200, customized: true,
    }],
  };
  await page.route('**/api/store/sales-orders/cashier/owners?**', route =>
    route.fulfill({ json: { code: 0, data: [{ id: '8', name: original.ownerName }] } }));
  await page.route('**/api/store/sales-orders/1/edit?**', route => route.fulfill({ json: { code: 0, data } }));
  const writes = trackSalesOrderWrites(page);
  const updates: unknown[] = [];
  await page.route('**/api/store/sales-orders/1', route => {
    updates.push({ method: route.request().method(), body: route.request().postDataJSON() });
    return route.fulfill({ json: { code: 0, data: { id: original.id, number: original.number } } });
  });
  await page.goto(salesPage);
  const card = page.locator('.order-card');
  await expect(card.locator('header').getByRole('button', { name: '详情' })).toBeVisible();
  await expect(card.locator('.business-intro .order-toggle')).toHaveText('展开');
  const cashier = page.locator('.cashier');
  async function openEdit() {
    await card.locator('header').getByRole('button', { name: '操作' }).click();
    await page.locator('.t-dropdown__item:visible').filter({ hasText: '编辑订单' }).click();
    await expect(cashier).toContainText(original.number);
    await expect(cashier.locator('[data-order-total]')).toContainText('104.00');
    await cashier.getByRole('button', { name: '核对订单' }).click();
  }
  await openEdit();
  const review = cashier.locator('.cashier-checkout');
  const phone = review.locator('.buyer input').first();
  await expect(phone).toHaveValue(contact.phone);
  await expect(review.locator('.receiver input').last()).toHaveValue(contact.recipientPhone);
  await expect(review.locator('.checkout-owner .t-input__inner')).toHaveValue(original.ownerName);
  await expect(review.locator('textarea').first()).toHaveValue(data.note);
  await expect(review.locator('.goods')).toContainText('原单商品');
  await expect(review.locator('.goods')).toContainText('定制');
  await phone.fill('13900000000');
  await cashier.getByRole('button', { name: '退出（或按ESC键）' }).click();
  await expect(cashier).toHaveCount(0);
  expect(writes).toEqual([]);
  await openEdit();
  await expect(phone).toHaveValue(contact.phone);
  await phone.fill('13900000003');
  await review.getByRole('button', { name: '保存修改' }).click();
  await expect(cashier).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(updates).toEqual([{ method: 'PUT', body: {
    context: '1:2:7', version: data.version, ownerAccountId: '8', note: data.note,
    contact: { ...contact, phone: '13900000003' },
    lines: [{ lineId: '91', product: 'finished:22', spec: 'finished:22:33', quantity: 2, cents: 5200, customized: true }],
  } }]);
});

test('editing changes the responsible staff and groups checkout lines without rewriting the order sequence', async ({ page }) => {
  const pending = 'store.order-management.sales.pending.';
  await setup(page, 'store', ['view', 'edit', 'terms'].map(action => pending + action));
  const original = salesOrderFixture(1);
  await installSalesOrdersMock(page, [original]);
  const contact = {
    name: '原下单人', phone: '13800000001', recipientName: '收货人', recipientPhone: '13800000002',
    regionCode: '440606', region: '广东省佛山市顺德区', detail: '北滘镇8号',
  };
  const lines = [
    ['服务甲', 'service:1'], ['手工商品', null], ['配件甲', 'accessory:2'],
    ['成品甲', 'finished:3'], ['服务乙', 'service:4'],
  ].map(([name, product], index) => ({
    lineId: String(index + 1), product, name, specification: '样品', imageUrl: null, manualEntry: !product,
    spec: product?.startsWith('service:') ? product : product ? product + ':11' : null,
    cents: 500, quantity: 1, customized: false,
  }));
  await page.route('**/api/store/sales-orders/1/edit?**', route => route.fulfill({ json: { code: 0, data: {
    id: original.id, number: original.number, ownerAccountId: '8', ownerName: original.ownerName, version: 'v1',
    contact, note: '', lines,
  } } }));
  await page.route('**/api/store/sales-orders/cashier/owners?**', route =>
    route.fulfill({ json: { code: 0, data: [{ id: '13', name: '小李' }] } }));
  await page.route('**/api/store/sales-orders/1', route =>
    route.fulfill({ json: { code: 0, data: { id: original.id, number: original.number } } }));
  await page.goto(salesPage);
  await page.locator('.order-card').getByRole('button', { name: '操作' }).click();
  await page.locator('.t-dropdown__item:visible').filter({ hasText: '编辑订单' }).click();
  await page.locator('.cashier').getByRole('button', { name: '核对订单' }).click();
  const review = page.locator('.cashier-checkout');
  await expect(review.locator('.goods .one-line__value')).toHaveText(['成品甲', '配件甲', '手工商品', '服务甲', '服务乙']);
  const owner = review.locator('.checkout-owner .t-input__inner');
  await expect(owner).toHaveValue(original.ownerName);
  await owner.click();
  await page.locator('.t-select-option:visible').filter({ hasText: '小李' }).click();
  await expect(owner).toHaveValue('小李');
  const saved = page.waitForRequest(req => req.url().endsWith('/api/store/sales-orders/1') && req.method() === 'PUT');
  await review.getByRole('button', { name: '保存修改' }).click();
  const body = (await saved).postDataJSON();
  expect(body.ownerAccountId).toBe('13');
  expect(body.contact).toEqual(contact);
  expect(body.lines.map((line: { lineId: string }) => line.lineId)).toEqual(['1', '2', '3', '4', '5']);
  await expect(page.locator('.cashier')).toHaveCount(0);
});

test('confirmation blocks once and highlights missing fields on editing that order', async ({ page }) => {
  await setup(page);
  const order = salesOrderFixture(1);
  await installSalesOrdersMock(page, [order]);
  const issues = [
    { section: 'buyer', field: 'buyerName' }, { section: 'shipping', field: 'recipientPhone' },
    { section: 'goods', field: 'specification', lineId: '91' },
  ];
  await page.route('**/api/store/sales-orders/1/confirm/check', route =>
    route.fulfill({ json: { code: 0, data: { version: 'v1', issues, confirmed: false } } }));
  await page.route('**/api/store/sales-orders/cashier/owners?**', route =>
    route.fulfill({ json: { code: 0, data: [] } }));
  await page.route('**/api/store/sales-orders/1/edit?**', route => route.fulfill({ json: { code: 0, data: {
    id: order.id, number: order.number, ownerAccountId: '7', ownerName: '导购', version: 'v1',
    contact: { name: '', phone: '13800000001', recipientName: '李四', recipientPhone: '',
      regionCode: '440606', region: '广东省佛山市顺德区', detail: '北滘镇8号' },
    lines: [{ lineId: '91', manualEntry: true, name: '样品', specification: '', quantity: 1, cents: 0 }],
  } } }));
  const writes = trackSalesOrderWrites(page);
  await page.goto(salesPage);
  const menu = page.locator('.order-card header').getByRole('button', { name: '操作' });
  await menu.click();
  await page.locator('.t-dropdown__item:visible').filter({ hasText: '确认订单' }).click();
  await expect(page.locator('.t-message:visible')).toHaveText('订单信息不完整，请先编辑订单并完善相关信息');
  await expect(page.locator('.t-dialog:visible')).toHaveCount(0);
  await expect(page.locator('.t-dropdown__item:visible')).toHaveCount(0);
  await expect(menu).toBeEnabled();
  await menu.click();
  await page.locator('.t-dropdown__item:visible').filter({ hasText: '编辑订单' }).click();
  const review = page.locator('.cashier-checkout');
  await expect(review.locator('.buyer')).toContainText('请输入姓名');
  await expect(review.locator('.receiver')).toContainText('请输入联系电话');
  await expect(review.locator('.goods')).toContainText('完善商品规格');
  await review.locator('.buyer input').last().fill('张三');
  await expect(review.locator('.buyer')).not.toContainText('请输入姓名');
  await expect(review.locator('.receiver')).toContainText('请输入联系电话');
  expect(writes.map(url => new URL(url).pathname)).toEqual(Array(2).fill('/api/store/sales-orders/1/confirm/check'));
});

test('confirmation cancel leaves order pending and submit refreshes pending list', async ({ page }) => {
  await setup(page);
  const order = salesOrderFixture(1);
  let confirmations = 0;
  await page.route(salesOrdersApi, route => route.fulfill({ json: { code: 0,
    data: salesOrdersPage(confirmations ? [] : [order], new URL(route.request().url()).searchParams) } }));
  await page.route('**/api/store/sales-orders/1/confirm/check', route =>
    route.fulfill({ json: { code: 0, data: { version: 'v1', issues: [], confirmed: false } } }));
  await page.route('**/api/store/sales-orders/1/confirm', route => {
    expect(route.request().postDataJSON()).toEqual({ context: '1:2:7', version: 'v1' });
    confirmations++;
    return route.fulfill({ json: { code: 0, data: { issues: [], confirmed: true } } });
  });
  await page.goto(salesPage);
  const dialog = page.locator('.t-dialog:visible');
  for (const button of ['取消', '确认订单']) {
    await page.locator('.order-card header').getByRole('button', { name: '操作' }).click();
    await page.locator('.t-dropdown__item:visible').filter({ hasText: '确认订单' }).click();
    await expect(dialog).toContainText('确认后将无法修改订单商品、规格、数量及价格');
    expect(confirmations).toBe(0);
    await dialog.getByRole('button', { name: button, exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
  await expect(page.locator('.order-card')).toHaveCount(0);
  await expect(page.locator('.t-message:visible')).toHaveText('订单确认成功');
  expect(confirmations).toBe(1);
});

test('sales list opens details, keeps expansion and exits copy without writing orders', async ({ page }) => {
  await setup(page);
  const first = salesOrderFixture(1);
  await installSalesOrdersMock(page, [first, salesOrderFixture(2, { status: 'shipped' })]);
  await page.route('**/api/store/sales-orders/1/copy?**', route => {
    expect(new URL(route.request().url()).searchParams.get('context')).toBe('1:2:7');
    const line = first.lines[0]!;
    return route.fulfill({ json: { code: 0, data: {
      id: first.id, number: first.number, version: first.version, ownerAccountId: '7', ownerName: first.ownerName,
      contact: {}, note: '', lines: [{
        lineId: line.id, product: 'finished:1', spec: 'finished:1:1', imageUrl: null, manualEntry: false,
        name: line.name, specification: line.specification, quantity: line.quantity, cents: line.price * 100,
      }],
    } } });
  });
  await page.goto(salesPage);
  await expect(page.getByText('订单管理', { exact: true })).toBeVisible();
  const id = page.getByText(first.number, { exact: true });
  await expect(id).toBeVisible();
  await expect(id).not.toHaveAttribute('role');
  await expect(id).not.toHaveAttribute('tabindex');
  await expect(id.locator('..')).toHaveCSS('color', 'rgb(91, 117, 166)');
  await expect(id.locator('xpath=ancestor::header')).toHaveCSS('border-left-color', 'rgb(91, 117, 166)');
  await expect(id.locator('..')).toHaveCSS('font-weight', '600');
  await id.click();
  await expect(page.locator('.t-dialog:visible')).toHaveCount(0);
  for (const label of ['新增订单', '安排发货', '登记收款', '登记退款'])
    await expect(page.getByRole('main').getByRole('button', { name: label, exact: true })).toHaveCount(0);
  const writes = trackSalesOrderWrites(page);
  const card = page.locator('[data-order-id="1"]');
  await card.getByRole('button', { name: '操作', exact: true }).click();
  const actions = page.locator('.t-dropdown__item:visible');
  await expect(actions).toHaveText([
    '编辑订单', '确认订单', '复制开单', '登记收款', '登记退款', '取消商品并结算', '调整运费、交期或负责人',
  ]);
  await expect(page.getByText('以下操作尚未接入，暂不可用', { exact: true })).toHaveCount(0);
  await expect(page.locator('.t-dropdown__item--disabled:visible')).toHaveCount(0);
  await actions.filter({ hasText: '复制开单' }).click();
  await expect(actions).toHaveCount(0);
  const cashier = page.locator('.cashier');
  await expect(cashier.locator('.cashier-header')).toContainText('复制开单');
  await cashier.getByRole('button', { name: '退出（或按ESC键）' }).click();
  await expect(cashier).toHaveCount(0);
  await expect(card.getByText('待确认', { exact: true })).toBeVisible();
  await expect(page.locator('.t-dialog:visible, .t-message:visible')).toHaveCount(0);
  await card.locator('.order-toggle').click();
  await expect(card.locator('.order-goods')).toBeVisible();
  await card.getByRole('button', { name: '详情', exact: true }).click();
  const main = page.getByRole('main');
  await expect(main.getByRole('button', { name: '返回列表' })).toBeVisible();
  for (const value of [first.number, first.ownerName, first.phone, first.lines[0]!.name, first.lines[0]!.sku])
    await expect(main).toContainText(value);
  await expect(main.getByText('XS0000000000002')).toHaveCount(0);
  await main.getByRole('button', { name: '返回列表' }).click();
  await expect(card.locator('.order-goods')).toBeVisible();
  expect(writes).toEqual([]);
  await page.reload();
  await expect(id).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), legacyCacheKey)).toBeNull();
});

test('single granted status hides tabs and shows only its real rows', async ({ page }) => {
  await setup(page, 'store', ['store.order-management.sales.completed.view']);
  const complete = salesOrderFixture(3, { status: 'completed' });
  await installSalesOrdersMock(page, [salesOrderFixture(1), complete], ['completed']);
  await page.goto(salesPage);
  await expect(page.getByText(complete.number, { exact: true })).toBeVisible();
  await expect(page.getByText('XS0000000000001', { exact: true })).toHaveCount(0);
  await expect(page.locator('.t-tabs__nav-item')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '新增订单', exact: true })).toHaveCount(0);
  await expect(page.locator('.order-card__actions')).toHaveCount(0);
});

test('sales order cards omit dispatch even with a plan grant and keep authorized menu options', async ({ page }) => {
  await setup(page, 'store', ['view', 'plan', 'supply', 'receipt'].map((action) =>
    'store.order-management.sales.confirmed.' + action));
  await installPaymentNameMocks(page, ['定金']);
  const order = salesOrderFixture(1, { status: 'confirmed' });
  await installSalesOrdersMock(page, [
    order,
    salesOrderFixture(2, { status: 'confirmed', pending: 0, shipped: 1 }),
  ], ['confirmed']);
  await page.route('**/api/store/sales-orders/1/receipts/context?**', route => {
    expect(new URL(route.request().url()).searchParams.get('context')).toBe('1:2:7');
    return route.fulfill({ json: { code: 0, data: {
      ...order, total: order.total.toFixed(2), received: order.received.toFixed(2), address: '测试路 1 号',
    } } });
  });
  await page.goto(salesPage);
  const first = page.locator('[data-order-id="1"]');
  const second = page.locator('[data-order-id="2"]');
  const writes = trackSalesOrderWrites(page);
  await expect(first.getByRole('button', { name: '安排发货' })).toHaveCount(0);
  await expect(second.getByRole('button', { name: '安排发货' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '详情', exact: true })).toHaveCount(0);
  await first.getByRole('button', { name: '操作', exact: true }).click();
  await expect(page.locator('.t-dropdown__item:visible')).toHaveText(['登记收款']);
  await expect(page.getByText('向供应链下单', { exact: true })).toHaveCount(0);
  await page.locator('.t-dropdown__item:visible').filter({ hasText: '登记收款' }).click();
  await expect(page.locator('.t-dropdown__item:visible')).toHaveCount(0);
  const dialog = page.locator('.t-dialog:visible').filter({ hasText: '登记收款' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(writes).toEqual([]);
  await second.getByRole('button', { name: '操作', exact: true }).click();
  await expect(page.locator('.t-dropdown__item:visible')).toHaveText(['登记收款']);
});

test('sales details default to logistics for each product without inventing tracking, returns or custom records', async ({ page }) => {
  await setup(page);
  const order = salesOrderFixture(1, { status: 'shipped', shipped: 7, quantity: 9, pending: 2 });
  const base = order.lines[0]!;
  order.lines = [
    { ...base, name: '浴室柜', shipped: 1, pending: 0 },
    { ...base, id: '2', name: '餐椅', quantity: 6, shipped: 6, pending: 0 },
    { ...base, id: '3', name: '定制桌', customized: true, manualEntry: true },
    { ...base, id: '4', name: '安装', sourceType: 'service', serviceStatus: 'not_started' },
  ];
  await installSalesOrdersMock(page, [order], ['shipped']);
  const writes = trackSalesOrderWrites(page);
  await page.goto(salesPage);
  await page.getByRole('button', { name: '详情', exact: true }).click();
  const view = page.locator('.sales-order-detail');
  await expect(view).toContainText('137****0001');
  await expect(view).toContainText('送货前联系');
  const rows = view.getByRole('option');
  await expect(rows.first()).toHaveAttribute('aria-selected', 'true');
  const panel = view.locator('#product-detail');
  const activeTab = panel.locator('.t-tabs__nav-item.t-is-active');
  await expect(view).not.toContainText('示例');
  await expect(view.locator('.case-count, .returned')).toHaveCount(0);
  await expect(rows.nth(1).locator('.sent-count')).toHaveText('6');
  for (const i of [0, 1, 2]) {
    if (i) await rows.nth(i).click();
    await expect(rows.nth(i)).toHaveAttribute('aria-selected', 'true');
    await expect(activeTab).toHaveText('物流');
    await expect(panel).toContainText('暂无物流信息');
    await expect(panel.locator('.parcel-trace')).toHaveCount(0);
    await panel.getByText('售后 (0)', { exact: true }).click();
    await expect(panel).toContainText('暂无售后记录');
    await expect(panel.locator('.case-row')).toHaveCount(0);
  }
  await panel.locator('.t-tabs__nav-item').filter({ hasText: '定制' }).click();
  await expect(panel).toContainText('暂无定制记录');
  await expect(panel.locator('.custom-record')).toHaveCount(0);
  await rows.last().click();
  await expect(panel).toContainText('未开始');
  await expect(panel.locator('.case-history')).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('sales detail rechecks the active store before opening', async ({ page }) => {
  await setup(page);
  await installSalesOrdersMock(page, [salesOrderFixture(1)]);
  await page.goto(salesPage);
  const detail = page.getByRole('button', { name: '详情', exact: true });
  await expect(detail).toBeVisible();
  await page.route('**/api/admin/auth/contexts', (route) => route.fulfill({ json: { code: 0, data: [] } }));
  await detail.click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('订单商品快照', { exact: true })).toHaveCount(0);
});

test('a superseded sales query cannot replace the current tab data', async ({ page }) => {
  await setup(page);
  const orders = [salesOrderFixture(1), salesOrderFixture(2, { status: 'shipped' })];
  let release: () => void = () => {};
  let begin: () => void = () => {};
  let settle: () => void = () => {};
  const settled = new Promise<void>((resolve) => { settle = resolve; });
  const waiting = new Promise<void>((resolve) => { begin = resolve; });
  const hold = new Promise<void>((resolve) => { release = resolve; });
  await page.route(salesOrdersApi, async (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (query.get('keyword')) {
      begin();
      await hold;
    }
    await route.fulfill({ json: { code: 0, data: salesOrdersPage(orders, query) } }).catch(() => {});
    if (query.get('keyword')) settle();
  });
  await page.goto(salesPage);
  await expect(page.getByText(orders[0]!.number, { exact: true })).toBeVisible();
  await page.getByPlaceholder(/订单号.*客户姓名.*联系电话/).fill('接口客户');
  // Switch tabs within the 200 ms before the loading overlay intercepts clicks.
  // Keep browser time still while Playwright and the network process the two actions.
  const now = new Date();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await waiting;
  await page.locator('.t-tabs__nav-item').filter({ hasText: '已发货（1）' }).click();
  await page.clock.resume();
  await expect(page.getByText(orders[1]!.number, { exact: true })).toBeVisible();
  release();
  await settled;
  await expect(page.getByText(orders[1]!.number, { exact: true })).toBeVisible();
  await expect(page.getByText(orders[0]!.number, { exact: true })).toHaveCount(0);
});
for (const audience of ['admin', 'supplier', 'supply-chain'])
  test(`${audience} cannot enter the store order prototype`, async ({ page }) => {
    await setup(page, audience);
    await page.goto(productWarehouseUrl('/store/order-management/sales'));
    await expect(page).not.toHaveURL(/order-management/);
    await expect(page.getByText('订单管理', { exact: true })).toHaveCount(0);
  });

test('payment configuration starts empty and supports CRUD without rewriting historical receipts', async ({ page }) => {
  await setup(page);
  await page.goto(productWarehouseUrl('/store/order-management/settings'));
  await page.getByText('订单管理', { exact: true }).click();
  await expect(page.getByText('款项配置', { exact: true })).toBeVisible();
  await expect(page.getByText('订单管理前端原型', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('cell', { name: '首付款', exact: true })).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: '创建人', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: '创建时间', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '新增', exact: true }).click();
  let dialog = page.locator('.t-dialog:visible').filter({ hasText: '新增款项名称' });
  await dialog.getByPlaceholder('请输入名称', { exact: true }).fill('全款');
  await dialog.getByRole('button', { name: '确认新增', exact: true }).click();
  await expect(page.getByText('已新增“全款”', { exact: true })).toBeVisible();
  let row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: '全款', exact: true }) });
  await expect(row.getByText('原型导购', { exact: true })).toBeVisible();
  await expect(row).toContainText(/20\d{2}/);
  await row.getByText('编辑', { exact: true }).click();
  dialog = page.locator('.t-dialog:visible').filter({ hasText: '编辑款项名称' });
  await expect(dialog.getByPlaceholder('请输入名称', { exact: true })).toHaveValue('全款');
  await dialog.getByPlaceholder('请输入名称', { exact: true }).fill('成交款');
  await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
  await expect(page.getByText('修改成功', { exact: true })).toBeVisible();
  row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: '成交款', exact: true }) });
  await row.getByText('停用', { exact: true }).click();
  await expect(row.locator('.t-tag')).toHaveText('启用');
  await page.locator('.t-dialog:visible').getByRole('button', { name: '取消', exact: true }).click();
  await expect(row.locator('.t-tag')).toHaveText('启用');
  await row.getByText('停用', { exact: true }).click();
  await page.locator('.t-dialog:visible').getByRole('button', { name: '确认停用', exact: true }).click();
  await expect(page.getByText('已停用“成交款”', { exact: true })).toBeVisible();
  await expect(row.locator('.t-tag')).toHaveText('停用');
  await row.getByText('启用', { exact: true }).click();
  await expect(row.locator('.t-tag')).toHaveText('停用');
  await page.locator('.t-dialog:visible').getByRole('button', { name: '确认启用', exact: true }).click();
  await expect(page.getByText('已启用“成交款”', { exact: true })).toBeVisible();
  await row.getByText('删除', { exact: true }).click();
  await page.locator('.t-dialog:visible').getByRole('button', { name: '确认删除', exact: true }).click();
  await expect(row).toHaveCount(0);
  await expect(page.getByText('已删除“成交款”', { exact: true })).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('zdm-order-prototype-v1:1:2:7:7') || 'null'));
  expect(saved).not.toHaveProperty('paymentNames');
  expect(saved).not.toHaveProperty('settings');
  expect(saved.orders.find((o: { status: string }) => o.status === 'completed').payments[0].nature).toBe('全款');
  await expect(page.locator('.t-tabs__nav-item')).toHaveCount(0);
  await expect(page.getByText('收退款渠道', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '新增', exact: true }).click();
  dialog = page.locator('.t-dialog:visible').filter({ hasText: '新增款项名称' });
  await dialog.getByPlaceholder('请输入名称', { exact: true }).fill('预付款');
  await dialog.getByRole('button', { name: '确认新增', exact: true }).click();
  await page.evaluate(() => {
    const key = 'zdm-order-prototype-v1:1:2:7:7';
    const state = JSON.parse(localStorage.getItem(key) || 'null');
    state.settings = [{ id: 'nature-0', group: 'nature', name: '首付款', enabled: true }];
    localStorage.setItem(key, JSON.stringify(state));
  });
  await page.reload();
  await expect(page.getByRole('cell', { name: '首付款', exact: true })).toHaveCount(0);
  await expect(page.getByRole('cell', { name: '预付款', exact: true })).toBeVisible();

});

test('cashier shows the branded default for a manual item without an upload', async ({ page }) => {
  await setup(page, 'store', ['store.order-management.sales.pending.view', 'store.order-management.sales.pending.create']);
  await installSalesOrdersMock(page, []);
  await page.goto(salesPage);
  await page.getByRole('button', { name: '收银台', exact: true }).click();
  const cashier = page.locator('.cashier');
  await cashier.getByRole('button', { name: '手动添加', exact: true }).click();
  const form = page.getByRole('dialog', { name: '添加商品' });
  await form.getByPlaceholder('请输入商品名称').fill('无图餐椅');
  await form.getByPlaceholder('请输入规格').fill('原木');
  await form.getByPlaceholder('请输入单价').fill('168');
  await form.getByRole('button', { name: '确认新增' }).click();
  await expect(form).toBeHidden();
  const image = cashier.locator('.product-picture img');
  await expect(image).toHaveAttribute('src', /store-services\/default-image\.png/);
  await expect(image).toHaveJSProperty('naturalWidth', 1254);
  await expect(image).toHaveJSProperty('naturalHeight', 1254);
});

test('order number copies in full and manual items use the cashier default image', async ({ page }) => {
  await setup(page);
  const order = salesOrderFixture(1);
  order.lines[0] = { ...order.lines[0]!, name: '榻榻米', manualEntry: true, sku: '', imageUrl: null };
  await installSalesOrdersMock(page, [order]);
  await page.goto(salesPage);
  const card = page.locator('.order-card');
  const copy = card.getByRole('button', { name: `复制订单号 ${order.number}`, exact: true });
  await expect(copy.locator('svg')).toHaveCSS('width', '10px');
  await expect(copy.locator('svg')).toHaveCSS('height', '10px');
  const number = await card.getByText(order.number, { exact: true }).boundingBox();
  const icon = await copy.locator('svg').boundingBox();
  expect(Math.abs(number!.y + number!.height / 2 - icon!.y - icon!.height / 2)).toBeLessThan(1);
  await expect(card.getByText('定制商品')).toHaveCount(0);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { document.body.dataset.copiedNumber = text; } },
    });
  });
  await copy.click();
  await expect(page.locator('body')).toHaveAttribute('data-copied-number', order.number);
  await expect(page.getByText('订单号已复制', { exact: true })).toBeVisible();
  await card.locator('.order-toggle').click();
  await expect(card.locator('.order-product__details')).toHaveText('手动添加');
  await expect(card.locator('.order-product__sku')).toHaveCount(0);
  const image = card.getByRole('img', { name: '榻榻米', exact: true });
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute('src', /store-services\/default-image\.png/);
  await expect(card.getByRole('button', { name: '查看榻榻米大图' })).toHaveCount(0);
});

test('customized lines keep their source tags and summarize only active quantities per order', async ({ page }) => {
  await setup(page);
  const order = salesOrderFixture(1, { quantity: 6, pending: 6 });
  const item = order.lines[0]!;
  order.lines = [
    { ...item, customized: true, quantity: 4, cancelled: 1, pending: 3 },
    { ...item, id: '1-2', sourceType: null, manualEntry: true, customized: true, sku: '', quantity: 2, pending: 2 },
    { ...item, id: '1-3', customized: true, cancelled: 1, pending: 0 },
    { ...item, id: '1-4' },
  ];
  await installSalesOrdersMock(page, [order, salesOrderFixture(2)]);
  await page.goto(salesPage);
  const card = page.locator('[data-order-id="1"]');
  const summary = card.locator('.order-metric').filter({ hasText: '定制商品' });
  const reminder = summary.locator('.t-tag--primary');
  await expect(reminder).toHaveText('含定制商品');
  await expect(card.locator('.order-card__identity').getByText('含定制商品')).toHaveCount(0);
  await expect(summary.getByText('定制商品', { exact: true })).toHaveCount(0);
  await expect(summary).toContainText('2 项（共 5 件）');
  await expect(page.locator('[data-order-id="2"]').getByText('定制商品')).toHaveCount(0);
  await card.locator('.order-toggle').click();
  await expect(summary).toBeVisible();
  await expect(reminder).toBeVisible();
  const details = card.locator('.order-product__details');
  await expect(details.nth(0).locator('.order-product__sku + .t-tag')).toHaveText('定制');
  await expect(details.nth(3).locator('.t-tag')).toHaveText(['手动添加', '定制']);
  await expect(details.nth(3).locator('.order-product__sku')).toHaveCount(0);
  await expect(details.nth(2)).toHaveText('SKU-ORDER');
});

test('sales lines group stably and show read-only service milestones instead of shipment counts', async ({ page }) => {
  await setup(page);
  const order = salesOrderFixture(1, { quantity: 9, shipped: 3, pending: 6 });
  const item = order.lines[0]!;
  const services = (['not_started', 'scheduling', 'accepted', 'in_progress', 'completed'] as const).map((serviceStatus, i) => ({
    ...item, id: 's' + i, name: '服务' + i, sourceType: 'service' as const, serviceStatus,
    shipped: i >= 2 ? 1 : 0, pending: i >= 2 ? 0 : 1,
  }));
  order.lines = [
    services[0]!, { ...item, id: 'm', sourceType: null, manualEntry: true, name: '补录' },
    { ...item, id: 'a', sourceType: 'accessory', name: '配件甲' }, services[1]!,
    { ...item, id: 'f2', name: '成品乙', customized: true }, services[2]!,
    { ...item, id: 'f1', name: '成品甲' }, services[3]!, services[4]!,
  ];
  await installSalesOrdersMock(page, [order]);
  await page.goto(salesPage);
  const card = page.locator('[data-order-id="1"]');
  await expect(card.locator('.shipping-value')).toContainText('已发 3 / 共 9');
  await card.locator('.order-toggle').click();
  const goods = card.locator('.order-goods');
  await expect(goods.locator('.order-product__name')).toHaveText([
    '成品乙', '成品甲', '配件甲', '补录', '服务0', '服务1', '服务2', '服务3', '服务4',
  ]);
  await expect(goods.getByText('已发 0 / 待发 1', { exact: true })).toHaveCount(4);
  await expect(goods.locator('tbody td:last-child')).toHaveText([
    '已发 0 / 待发 1', '已发 0 / 待发 1', '已发 0 / 待发 1', '已发 0 / 待发 1',
    '未开始', '预约中', '已接单', '进行中', '已完成',
  ]);
  const tracks = goods.locator('.service-progress__track');
  for (const [i, filled] of [0, 1, 2, 3, 4].entries()) {
    await expect(tracks.nth(i).locator('span')).toHaveCount(4);
    await expect(tracks.nth(i).locator('.filled')).toHaveCount(filled);
  }
  const tags = goods.locator('.service-progress .t-tag');
  expect(await tags.evaluateAll((nodes) => new Set(nodes.map((tag) => getComputedStyle(tag).color)).size)).toBe(5);
  for (const selector of ['th', 'td', '.order-product__name']) {
    await expect(goods.locator(selector).first()).toHaveCSS('font-size', '12px');
  }
  await card.getByRole('button', { name: '详情', exact: true }).click();
  const detail = page.locator('#product-detail');
  for (const [i, label] of ['未开始', '预约中', '已接单', '进行中', '已完成'].entries()) {
    const row = page.getByRole('option').filter({ hasText: '服务' + i });
    await expect(row.locator('.progress')).toHaveText(label);
    await row.click();
    await expect(detail.locator('.block span')).toHaveText(label);
    await expect(detail.locator('.case-history')).toHaveCount(0);
  }
});

test('partitioned order cards retain summaries and independently toggle product details', async ({ page }) => {
  await setup(page);
  const firstId = '1', secondId = '2';
  const shipped = salesOrderFixture(3, { status: 'shipped', quantity: 4, shipped: 2, pending: 2 });
  shipped.lines[0] = { ...shipped.lines[0]!, quantity: 4, shipped: 2, pending: 2 };
  await installSalesOrdersMock(page, [salesOrderFixture(1), salesOrderFixture(2), shipped]);
  await page.goto(salesPage);
  const cards = page.locator('.order-card');
  await expect(cards).toHaveCount(3);
  await expect(page.locator('.order-card-row > td')).toHaveCount(3);
  await expect(page.getByRole('main').getByText('序号', { exact: true })).toHaveCount(0);
  const first = page.locator(`[data-order-id="${firstId}"]`),
    second = page.locator(`[data-order-id="${secondId}"]`);
  for (const label of ['客户', '负责人', '创建人', '创建时间', '成交金额', '收款情况', '发货进度', '异常'])
    await expect(first.locator('.business-intro, .metric-band').getByText(label, { exact: true })).toBeVisible();
  await expect(page.locator('.order-goods')).toHaveCount(0);
  await expect(first.locator('.meta-phone')).toHaveText('138****0001');
  await expect(page.locator('.sales-order-toolbar')).toHaveCount(0);
  await first.locator('.order-toggle').click();
  await expect(first.locator('.order-goods')).toBeVisible();
  await expect(second.locator('.order-goods')).toHaveCount(0);
  await expect(first.getByRole('columnheader')).toHaveText([
    '商品信息',
    '规格',
    '单价',
    '购买数量',
    '金额',
    '发货进度',
  ]);
  await expect(first.getByRole('img', { name: '订单商品快照', exact: true })).toBeVisible();
  await expect(first.locator('.order-product__text')).toContainText('SKU-ORDER');
  const imageTrigger = first.getByRole('button', { name: '查看订单商品快照大图', exact: true });
  const imageDialog = page.locator('.t-dialog:visible');
  await imageTrigger.click();
  await expect(imageDialog.getByRole('img', { name: '订单商品快照', exact: true })).toBeVisible();
  await imageDialog.getByRole('img', { name: '订单商品快照', exact: true }).click();
  await expect(imageDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(imageDialog).toHaveCount(0);
  await imageTrigger.click();
  await imageDialog.locator('.t-dialog__close').click();
  await expect(imageDialog).toHaveCount(0);
  await imageTrigger.click();
  await page.mouse.click(5, 5);
  await expect(imageDialog).toHaveCount(0);
  await expect(first.locator('.order-goods')).toBeVisible();

  await first.locator('.order-toggle').click();
  await expect(first.locator('.order-goods')).toHaveCount(0);
  await expect(first.getByText('成交金额', { exact: true })).toBeVisible();
  await second.locator('.order-toggle').click();
  await first.locator('.order-toggle').click();
  await expect(page.locator('.order-goods')).toHaveCount(2);
  await first.locator('.order-toggle').press('Enter');
  await expect(page.locator('.order-goods')).toHaveCount(1);
  await page
    .locator('.t-tabs__nav-item')
    .filter({ hasText: /^已发货（\d+）$/ })
    .click();
  await expect(page.locator('.order-goods')).toHaveCount(0);
  await page.locator('.order-toggle').click();
  await expect(page.locator('.order-goods').getByText('已发 2 / 待发 2', { exact: true })).toBeVisible();
});


test('all sales orders share existing filters and each row keeps its own permissions', async ({ page }) => {
  await setup(page, 'store', ['pending.view', 'pending.edit', 'shipped.view', 'shipped.plan', 'shipped.supply']
    .map(key => 'store.order-management.sales.' + key));
  await installSalesOrdersMock(page, [
    salesOrderFixture(1), salesOrderFixture(2, { status: 'shipped' }), salesOrderFixture(3, { status: 'cancelled' }),
  ], ['pending', 'shipped']);
  const writes = trackSalesOrderWrites(page);
  const initial = page.waitForRequest(salesOrdersApi);
  await page.goto(salesPage);
  expect(new URL((await initial).url()).searchParams.get('status')).toBe('all');
  const tabs = page.locator('.sales-order-filter-card .t-tabs__nav-item');
  await expect(tabs).toHaveText(['全部（2）', '待确认（1）', '已发货（1）']);
  await expect(tabs.first()).toHaveClass(/t-is-active/);
  await expect(page.locator('.order-card')).toHaveCount(2);
  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveClass(/t-is-active/);
  await expect(page.locator('.order-card')).toHaveCount(1);
  const labels = page.locator('.sales-order-filter-card .t-form__label');
  const standard = await labels.allTextContents();
  await tabs.first().click();
  await expect(page.locator('.order-card')).toHaveCount(2);
  await expect(labels).toHaveText(standard);
  await expect(page.locator('[data-order-id="3"]')).toHaveCount(0);
  const pending = page.locator('[data-order-id="1"]');
  const shipped = page.locator('[data-order-id="2"]');
  await expect(pending.getByRole('button', { name: '安排发货' })).toHaveCount(0);
  await expect(shipped.getByRole('button', { name: '安排发货' })).toHaveCount(0);
  await expect(shipped.locator('.order-card__actions')).toHaveCount(0);
  await expect(shipped.getByRole('button', { name: '操作', exact: true })).toHaveCount(0);
  await pending.getByRole('button', { name: '操作', exact: true }).click();
  await expect(page.locator('.t-dropdown__item:visible')).toHaveText(['编辑订单']);
  await tabs.first().click();
  await page.getByPlaceholder(/订单号.*客户姓名.*联系电话/).fill('接口客户 2');
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect(page.locator('.order-card')).toHaveCount(1);
  await expect(shipped).toBeVisible();
  await expect(tabs.first()).toHaveText('全部（2）');
  await page.getByRole('button', { name: '重置', exact: true }).click();
  await expect(page.locator('.order-card')).toHaveCount(2);
  await tabs.nth(2).click();
  await expect(page.locator('.order-card')).toHaveCount(1);
  await expect(shipped).toBeVisible();
  expect(writes).toEqual([]);
});

test('status totals remain scoped and the creation date filters matching active records', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-21T02:00:00Z'));
  await setup(page);
  await installSalesOrdersMock(page, [
    salesOrderFixture(1, { customerName: '十日创建客户' }),
    salesOrderFixture(2, { customerName: '十一日创建客户', createdAt: '2026-10-11T10:00:00' }),
    ...salesOrderStatuses.slice(1).map((status, index) => salesOrderFixture(index + 3, { status })),
  ]);
  await page.goto(salesPage);
  await expect(page.locator('.t-tabs__nav-item').filter({ hasText: '待确认（2）' })).toBeVisible();
  for (const label of ['已确认', '已发货', '已完成', '已取消'])
    await expect(page.locator('.t-tabs__nav-item').filter({ hasText: label + '（1）' })).toBeVisible();
  await page.getByPlaceholder('开始日期', { exact: true }).click();
  const date = page.locator('.t-date-picker__cell:visible').filter({ hasText: /^10$/ }).first();
  await date.click();
  await date.click();
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect(page.getByText('十日创建客户', { exact: true })).toBeVisible();
  await expect(page.getByText('十一日创建客户', { exact: true })).toHaveCount(0);
  await expect(page.locator('.t-tabs__nav-item').filter({ hasText: '待确认（2）' })).toBeVisible();
  await page.getByRole('button', { name: '重置', exact: true }).click();
  await expect(page.locator('.order-card')).toHaveCount(6);
  await expect(page.locator('.t-tabs__nav-item.t-is-active')).toHaveText('全部（6）');
});

test('status tabs stay aligned and order summaries keep their height and content positions when toggled', async ({
  page,
}) => {
  await setup(page);
  await installSalesOrdersMock(page, salesOrderStatuses.map((status, index) => salesOrderFixture(index + 1, { status })));
  await page.goto(salesPage);
  const tabs = page.locator('.sales-order-filter-card .t-tabs__nav-item');
  await expect(tabs).toHaveText(['全部（5）', '待确认（1）', '已确认（1）', '已发货（1）', '已完成（1）', '已取消（1）']);
  await expect(tabs.first()).toHaveClass(/t-is-active/);
  for (const selector of ['.meta-phone', '.meta-label', '.meta-secondary']) {
    await expect(page.locator(selector).first()).toHaveCSS('font-size', '12px');
    await expect(page.locator(selector).first()).toHaveCSS('line-height', '20px');
  }
  const card = page.locator('.order-card').first();
  const amount = card.locator('.order-metric__amount');
  const summaryLayout = () => card.locator('.metric-band').evaluate((band) => {
    const { top, height } = band.getBoundingClientRect();
    const positions = Array.from(band.querySelectorAll('.order-metric > *'), (item) => {
      const rect = item.getBoundingClientRect();
      return [rect.top - top, rect.height];
    });
    return { height, positions };
  });
  await expect(amount).toHaveCSS('font-size', '18px');
  await expect(amount).toHaveCSS('font-weight', '600');
  await expect(amount).toHaveCSS('line-height', '26px');
  const collapsed = await summaryLayout();
  for (const expanded of [true, false]) {
    await card.locator('.order-toggle').click();
    await expect(card.locator('.order-goods')).toHaveCount(expanded ? 1 : 0);
    await expect(amount).toHaveCSS('font-size', '18px');
    await expect(amount).toHaveCSS('line-height', '26px');
    expect(await summaryLayout()).toEqual(collapsed);
  }
  for (let index = 0; index < 6; index++) {
    const tab = tabs.nth(index);
    await tab.click();
    await expect(tab).toHaveCSS('font-size', '14px');
    await expect(tab).toHaveClass(/t-is-active/);
    await expect
      .poll(async () => {
        const item = await tab.boundingBox();
        const indicator = await page.locator('.sales-order-filter-card .t-tabs__bar').boundingBox();
        if (!item || !indicator) return Infinity;
        return Math.abs(item.x + item.width / 2 - indicator.x - indicator.width / 2);
      })
      .toBeLessThan(1);
  }
});


test('sales list only pages overflow and unchanged pagination preserves expanded goods', async ({ page }) => {
  await setup(page);
  const items = [salesOrderFixture(1)];
  await installSalesOrdersMock(page, items);
  await page.goto(salesPage);
  await expect(page.locator('.order-card')).toHaveCount(1);
  const pager = page.locator('.sales-order-list > .zdm-admin-pagination');
  await expect(pager).toHaveCount(0);
  items.push(...Array.from({ length: 10 }, (_, index) => salesOrderFixture(index + 2)));
  await page.reload();
  await expect(page.locator('.order-card')).toHaveCount(10);
  await page.locator('.order-toggle').first().click();
  await expect(page.locator('.order-goods')).toHaveCount(1);
  await pager.locator('.t-pagination__number.t-is-current').click();
  await expect(page.locator('.order-goods')).toHaveCount(1);
  await pager.locator('.t-pagination__btn-next').click();
  await expect(page.locator('.order-card')).toHaveCount(1);
  await expect(page.locator('.order-goods')).toHaveCount(0);
  await pager.locator('.t-pagination__btn-prev').click();
  await expect(page.locator('.order-card')).toHaveCount(10);
});

test('payment configuration API failures never fall back to local names and can be retried', async ({ page }) => {
  await setup(page);
  await page.route(
    '**/api/store/payment-names?*',
    async (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ code: 400, message: '款项配置暂时不可用', data: null }),
      }),
    { times: 1 },
  );
  await page.goto(productWarehouseUrl('/store/order-management/settings'));
  await expect(page.getByText('款项配置暂时不可用', { exact: true })).toBeVisible();
  await page.getByText('重试', { exact: true }).click();
  await expect(page.getByText('款项配置暂时不可用', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('cell', { name: '定金', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '新增', exact: true }).click();
  const dialog = page.locator('.t-dialog:visible');
  await dialog.getByPlaceholder('请输入名称', { exact: true }).fill('十个字符名称测试文字');
  await page.route('**/api/store/payment-names', (route) =>
    route.fulfill({
      status: 400,
      headers: { 'X-Zdm-Invalid-Field': 'name' },
      json: { code: 400, message: '该名称已存在', data: null },
    }), { times: 1 });
  await dialog.getByRole('button', { name: '确认新增', exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByPlaceholder('请输入名称', { exact: true })).toHaveValue('十个字符名称测试文字');
  await expect(dialog.getByText('该名称已存在', { exact: true })).toBeVisible();
  await dialog.getByPlaceholder('请输入名称', { exact: true }).fill('另一个名称');
  await page.route('**/api/store/payment-names', (route) =>
    route.fulfill({ status: 503, json: { code: 503, message: '款项服务暂不可用', data: null } }),
    { times: 1 },
  );
  await dialog.getByRole('button', { name: '确认新增', exact: true }).click();
  await expect(page.locator('.t-message.t-is-error')).toContainText('款项服务暂不可用');
  await expect(dialog.locator('.t-is-error')).toHaveCount(0);
  await expect(dialog.getByPlaceholder('请输入名称', { exact: true })).toHaveValue('另一个名称');
});

test('payment configuration uses server totals and corrects an emptied last page', async ({ page }) => {
  await setup(page);
  await page.goto(productWarehouseUrl('/store/order-management/settings'));
  await page.evaluate(async () => {
    for (let index = 1; index <= 11; index++)
      await fetch('/api/store/payment-names', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `货款${index}` }),
      });
  });
  await page.reload();
  const next = page.locator('.zdm-official-list-page .t-pagination__btn-next');
  await expect(next).not.toHaveClass(/t-is-disabled/);
  await next.click();
  const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: '货款1', exact: true }) });
  await expect(row).toBeVisible();
  await row.getByText('删除', { exact: true }).click();
  await page.locator('.t-dialog:visible').getByRole('button', { name: '确认删除', exact: true }).click();
  await expect(page.getByRole('cell', { name: '货款11', exact: true })).toBeVisible();
  await expect(page.locator('.t-pagination__number.t-is-current')).toHaveText('1');
  await expect(page.getByRole('cell', { name: '货款1', exact: true })).toHaveCount(0);
});

test('concurrent payment-name deletion refreshes the list and preserves the edit input', async ({ page }) => {
  await setup(page);
  await page.goto(productWarehouseUrl('/store/order-management/settings'));
  await page.evaluate(async () => {
    await fetch('/api/store/payment-names', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '待编辑货款' }),
    });
  });
  await page.reload();
  await page.getByRole('row').filter({ hasText: '待编辑货款' }).getByText('编辑', { exact: true }).click();
  const dialog = page.locator('.t-dialog:visible');
  await dialog.getByPlaceholder('请输入名称', { exact: true }).fill('填写中货款');
  await page.evaluate(async () => {
    await fetch('/api/store/payment-names/1?version=1', { method: 'DELETE' });
  });
  await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
  await expect(page.locator('.t-message.t-is-error')).toHaveText('修改失败：款项名称不存在或已删除');
  await expect(dialog.locator('.t-is-error')).toHaveCount(0);
  await expect(dialog.getByPlaceholder('请输入名称', { exact: true })).toHaveValue('填写中货款');
  await expect(page.getByRole('cell', { name: '待编辑货款', exact: true })).toHaveCount(0);
  expect(await page.evaluate(async () => (await (await fetch('/api/store/payment-names')).json()).data.total)).toBe(0);
});


test('sales reads clear server data on an authorization failure', async ({ page }) => {
  await setup(page);
  await installSalesOrdersMock(page, [salesOrderFixture(1)]);
  await page.goto(salesPage);
  await expect(page.locator('.order-card')).toHaveCount(1);
  await page.route(salesOrdersApi, (route) => route.fulfill({
    status: 403, json: { code: 403, message: '无权查看销售订单' },
  }));
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect(page.getByText('无权查看销售订单', { exact: true })).toBeVisible();
  await expect(page.locator('.order-card, .order-goods, .t-tabs__nav-item')).toHaveCount(0);
});

test('offline fulfillment stops and reconnection revalidates the store without deleting prototype data', async ({ page }) => {
  await setup(page);
  await page.goto(prototypePage);
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), legacyCacheKey)).not.toBeNull();
  await page.context().setOffline(true);
  await expect(page.getByText('门店状态待核验', { exact: true })).toBeVisible();
  await expect(page.getByText('请联网核验门店身份后再操作', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('zdm-admin-token'))).toBe('prototype-test-token');
  await page.route('**/api/admin/auth/contexts', (route) => route.fulfill({ json: { code: 0, data: [] } }));
  await page.context().setOffline(false);
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate((key) => localStorage.getItem(key), legacyCacheKey)).not.toBeNull();
});

for (const path of ['sales', 'fulfillment']) {
  test(`an already-open ${path} page invalidates periodically without a user action`, async ({ page }) => {
    await setup(page);
    await page.clock.install();
    if (path === 'sales') {
      await installSalesOrdersMock(page, [salesOrderFixture(1)]);
      await page.addInitScript((key) => localStorage.setItem(key, 'old-sales-cache'), legacyCacheKey);
    }
    await page.goto(productWarehouseUrl('/store/order-management/' + path));
    await expect(page.getByRole('main')).toBeVisible();
    const before = await page.evaluate(() => localStorage.getItem('zdm-order-prototype-v1:1:2:7:7'));
    expect(before).not.toBeNull();
    await page.route('**/api/admin/auth/contexts', (route) => route.fulfill({ json: { code: 0, data: [] } }));
    await page.clock.fastForward(15_000);
    await expect(page).toHaveURL(/\/login$/);
    expect(await page.evaluate(() => localStorage.getItem('zdm-order-prototype-v1:1:2:7:7'))).toBe(before);
  });
}

test('permanent deletion proof clears only matching browser orders and blocks stale identity replies', async ({
  page,
}) => {
  await setup(page);
  await installSalesOrdersMock(page, [salesOrderFixture(1)]);
  await page.goto(salesPage);
  await expect(page.locator('.order-card')).toHaveCount(1);
  await page.evaluate((key) => localStorage.setItem(key, 'purge-on-proof'), legacyCacheKey);
  const key = 'zdm-order-prototype-v1:1:2:7:7';
  const unrelated = 'zdm-order-prototype-v1:1:3:7:7';
  const fingerprint = createHash('sha256').update('zdm-store-cache-v1:1:2').digest('hex');
  await page.evaluate(({ unrelated }) => localStorage.setItem(unrelated, 'other store snapshot'), { unrelated });
  const checks: string[][] = [];
  await page.route('**/api/open/store-cache-exits', async (route) => {
    expect(route.request().headers().authorization).toBeUndefined();
    const requested = route.request().postDataJSON().fingerprints as string[];
    checks.push(requested);
    await route.fulfill({ json: { code: 0, data: requested.filter((value) => value === fingerprint) } });
  });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), key)).toBeNull();
  await expect(page.locator('.order-card')).toHaveCount(0);
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => localStorage.getItem('zdm-admin-token'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('zdm-admin-user'))).toBeNull();
  expect(checks[0]).toContain(fingerprint);
  expect(await page.evaluate((key) => localStorage.getItem(key), unrelated)).toBe('other store snapshot');
  await page.reload();
  await expect(page.locator('.order-card')).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBeNull();
  // The setup deliberately reintroduces stale auth on reload; it must be cleared even without an order cache.
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => localStorage.getItem('zdm-admin-token'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('zdm-admin-user'))).toBeNull();
});

test('expired login still permits proof-based cleanup and never sends its expired token', async ({ page }) => {
  await setup(page);
  const contexts = '/api/admin/auth/contexts';
  const exits = '/api/open/store-cache-exits';
  await page.addInitScript(({ contexts, exits }) => {
    const requests = { [contexts]: { pending: 0, settled: 0 }, [exits]: { pending: 0, settled: 0 } };
    Reflect.set(window, 'storeExitTestRequests', requests);
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const path = new URL(input instanceof Request ? input.url : input, location.href).pathname;
      const state = requests[path];
      if (!state) return originalFetch(input, init);
      state.pending++;
      const response = await originalFetch(input, init);
      const readJson = response.json.bind(response);
      response.json = async () => {
        const body = await readJson();
        // The application releases its pending request after consuming the response body.
        window.setTimeout(() => {
          state.pending--;
          state.settled++;
        }, 0);
        return body;
      };
      return response;
    };
  }, { contexts, exits });
  await page.goto(prototypePage);
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), legacyCacheKey)).not.toBeNull();
  const key = 'zdm-order-prototype-v1:1:2:7:7';
  const fingerprint = createHash('sha256').update('zdm-store-cache-v1:1:2').digest('hex');
  // Both the route guard and the monitor's first check must finish before focus starts a new check.
  await page.waitForFunction((path) => {
    const state = Reflect.get(window, 'storeExitTestRequests')[path];
    return state.settled >= 2 && state.pending === 0;
  }, contexts);
  await page.route('**' + contexts, (route) => route.fulfill({ status: 401, json: { code: 401 } }));
  const expired = page.waitForResponse((response) => new URL(response.url()).pathname === contexts && response.status() === 401);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expired;
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).not.toBeNull();
  await page.waitForFunction((path) => Reflect.get(window, 'storeExitTestRequests')[path].pending === 0, exits);
  await page.route('**' + exits, (route) => {
    expect(route.request().headers().authorization).toBeUndefined();
    return route.fulfill({ json: { code: 0, data: [fingerprint] } });
  });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), key)).toBeNull();
});

test('receipt overlay dismisses the form and long goods details scroll without a scrollbar', async ({ page }) => {
  await setup(page, 'store', ['view', 'receipt'].map(action => 'store.order-management.sales.confirmed.' + action));
  await installPaymentNameMocks(page, ['定金']);
  const order = salesOrderFixture(1, { status: 'confirmed', total: 100, received: 20, outstanding: 80 });
  await installSalesOrdersMock(page, [order], ['confirmed']);
  const lines = Array.from({ length: 12 }, (_, index) => ({ name: '商品' + (index + 1), specification: '标准款', quantity: 1 }));
  await page.route('**/api/store/sales-orders/1/receipts/context?**', route =>
    route.fulfill({ json: { code: 0, data: { ...order, total: '100.00', received: '20.00', lines, version: 'v1' } } }),
  );
  await page.goto(salesPage);
  await page.locator('[data-order-id="1"]').getByRole('button', { name: '操作' }).click();
  await page.locator('.t-dropdown__item:visible').getByText('登记收款').click();
  const dialog = page.locator('.t-dialog:visible').filter({ hasText: '登记收款' });
  await dialog.getByText('查看明细').click();
  const goods = page.locator('.goods-popup:visible');
  await expect(goods).toHaveCSS('scrollbar-width', 'none');
  await goods.hover();
  await page.mouse.wheel(0, 360);
  await expect.poll(() => goods.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await expect(goods).toHaveCSS('scrollbar-width', 'none');
  await dialog.getByText('查看明细').click();
  await expect(goods).toBeHidden();
  await page.locator('.t-dialog__position').filter({ has: dialog }).click({ position: { x: 5, y: 5 } });
  await expect(dialog).toBeHidden();
});

test('sales receipts use the current order, independent channels, receipt proofs and one atomic submit', async ({ page }) => {
  await setup(page, 'store', ['view','receipt'].map(action=>'store.order-management.sales.confirmed.'+action));
  await installPaymentNameMocks(page, ['定金','进度款']);
  const order = salesOrderFixture(1, {status:'confirmed', total:100, received:20, outstanding:80});
  await installSalesOrdersMock(page,[order],['confirmed']);
  const base='**/api/store/sales-orders/1/receipts';
  await page.route(base+'/context?**',route=>route.fulfill({json:{code:0,data:{...order,total:'100.00',received:'20.00',address:'文一路 1 号',version:'v1'}}}));
  const uploads:string[]=[];
  await page.route(base+'/proofs?**',route=>{
    uploads.push(route.request().method());
    return route.fulfill({json:{code:0,data:'101'}});
  });
  const submissions:Record<string,unknown>[]=[];
  let finishSubmit!: () => void;
  const pendingSubmit = new Promise<void>(resolve => { finishSubmit = resolve; });
  await page.route(base,async route=>{
    submissions.push(route.request().postDataJSON());
    await pendingSubmit;
    order.received=100;
    order.outstanding=0;
    return route.fulfill({json:{code:0,data:null}});
  });
  await page.goto(salesPage);
  await page.locator('[data-order-id="1"]').getByRole('button',{name:'操作'}).click();
  await page.locator('.t-dropdown__item:visible').getByText('登记收款').click();
  const dialog=page.locator('.t-dialog:visible');
  await expect(dialog).toContainText('文一路 1 号');
  await expect(dialog).toContainText(order.number);
  const entry=dialog.locator('.entry[data-current=true]');
  const chooseName=async(name:string)=>{
    await entry.locator('.entry-name input').first().click();
    const option=page.locator('.t-select-option:visible').filter({hasText:name});
    await option.click();
    await expect(dialog.locator('.receipt-choice[aria-pressed="true"]')).toContainText(name);
    await expect(option).toBeHidden();
  };
  await entry.getByRole('radio',{name:'现金'}).click();
  await entry.getByRole('radio',{name:'微信'}).click();
  await expect(entry.getByRole('radio',{checked:true})).toHaveText('微信');
  await chooseName('定金');
  await entry.locator('.entry-amount input').fill('30.01');
  await entry.locator('input[type=file]').first().setInputFiles({name:'电子回单.pdf',mimeType:'application/pdf',buffer:Buffer.from('proof')});
  await expect(entry).toContainText('电子回单.pdf');
  await dialog.getByRole('button',{name:'增加款项'}).click();
  await expect(dialog.getByRole('button',{name:'增加款项'})).toBeDisabled();
  await expect(entry).not.toContainText('电子回单.pdf');
  await entry.getByRole('radio',{name:'银行转账'}).click();
  await chooseName('进度款');
  await expect(dialog.locator('.receipt-choice').first()).toContainText('定金 · 微信');
  await expect(dialog.locator('.receipt-choice').last()).toContainText('进度款 · 银行转账');
  await entry.locator('.entry-amount input').fill('50.00');
  await dialog.getByRole('button',{name:'确认登记收款'}).click();
  await expect(entry).toContainText('累计超收 ¥ 0.01');
  expect(uploads).toHaveLength(0);
  expect(submissions).toHaveLength(0);
  await entry.locator('.entry-amount input').fill('49.99');
  await dialog.locator('textarea').fill('两笔合并登记');
  await dialog.getByRole('button',{name:'确认登记收款'}).click();
  try {
    await expect.poll(() => submissions.length).toBe(1);
    await page.locator('.t-dialog__position').filter({ has: dialog }).click({ position: { x: 5, y: 5 } });
    await expect(dialog).toBeVisible();
  } finally {
    finishSubmit();
  }
  await expect(dialog).toHaveCount(0);
  expect(uploads).toEqual(['POST']);
  expect(submissions).toEqual([expect.objectContaining({
    context:'1:2:7',version:'v1',remark:'两笔合并登记',
    items:[
      {paymentNameId:'1',version:1,amount:'30.01',channel:'微信',receivedAt:expect.stringMatching(/^\d{4}-\d\d-\d\d \d\d:\d\d$/),proofIds:['101']},
      {paymentNameId:'2',version:1,amount:'49.99',channel:'银行转账',receivedAt:expect.any(String),proofIds:[]},
    ],
  })]);
  await expect(page.locator('[data-order-id="1"]')).toContainText('已收 ¥ 100.00');
});
