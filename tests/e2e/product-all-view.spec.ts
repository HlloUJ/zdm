import { expect, test, type Locator, type Page } from '@playwright/test';
import { installAdminApiMocks } from './admin-api-mocks';
import { installAdminApiMocks as installAccessoryApiMocks } from './accessory-api-mocks';
const surfaces = [
  { path: '/finished-stock-management', client: 'admin', kind: 'finished-products' },
  { path: '/accessory-management', client: 'admin', kind: 'accessory-products' },
  { path: '/slab-management', client: 'admin', kind: 'slabs' },
  { path: '/supply-chain/finished-stock-management', client: 'supply-chain', kind: 'finished-products' },
  { path: '/supply-chain/accessory-management', client: 'supply-chain', kind: 'accessory-products' },
  { path: '/supply-chain/slab-management', client: 'supply-chain', kind: 'slabs' },
  { path: '/store/finished-stock-management', client: 'store', kind: 'store-finished-products' },
  { path: '/store/accessory-management', client: 'store', kind: 'store-accessory-products' },
];
type Surface = (typeof surfaces)[number];
const prefix = (surface: Surface) => `${surface.client}.${surface.path.split('/').at(-1)}`;
async function setup(page: Page, surface: Surface, permissions = ['all']) {
  await (surface.kind.includes('accessory') ? installAccessoryApiMocks : installAdminApiMocks)(page);
  await page.addInitScript(
    ({ surface, permissions }) => {
      localStorage.setItem('zdm-admin-token', 'dev-token');
      localStorage.setItem(
        'zdm-admin-user',
        JSON.stringify({
          id: 1,
          identityId: 1,
          name: '测试人员',
          clientCode: surface.client === 'store' ? 'admin' : surface.client,
          permissions,
          roles: ['OPERATOR'],
          dataPermission: 'all',
          ...(surface.client === 'store' ? { tenantId: 1, storeId: 2, storeType: 'cityPartner' } : {}),
        }),
      );
    },
    { surface, permissions },
  );
  const records = ['warehouse', 'selling', 'soldOut', 'recycle'].map((state, i) => ({
    id: 900 + i,
    productId: 900 + i,
    editVersion: 'select-' + (900 + i),
    name: `汇总商品-${state}`,
    sku: `ALL-${i}`,
    serialNo: `ALL-${i}`,
    status: state,
    sourceStatus: surface.client === 'store' ? 'selling' : state,
    effectiveStatus: state,
    sourceUnavailable: false,
    createdByName: '真实创建人',
    createdAt: `2026-10-0${i + 1}T09:00:00`,
    stateOperatorName: '本次状态操作人',
    stateOperatedAt: '2026-10-29T09:00:00Z',
    warehouseEntryType: state === 'warehouse' ? 'offShelf' : null,
    warehouseEntryReason: state === 'warehouse' ? '价格调整' : null,
    warehouseEntryDetail: null,
    stock: 2,
    totalStock: 2,
    variants: [],
    attributes: [],
    skus: [],
    specDimensions: [],
    markupPrices: [],
    guidePrices: [],
    offShelfRecords: [],
    imageUrls: [],
    mainImageUrls: [],
    attributeNames: {},
  }));
  await page.route(`**/api/admin/${surface.kind}`, (route) => route.fulfill({ json: { code: 0, data: records } }));
  await page.route(`**/api/admin/${surface.kind}/${surface.client === 'store' ? 'list/categories' : 'categories'}`, (route) =>
    route.fulfill({ json: { code: 0, data: [] } }),
  );
  await page.route(`**/api/admin/${surface.kind}/attribute-template-options`, (route) =>
    route.fulfill({ json: { code: 0, data: [] } }),
  );
  await page.goto(surface.path);
  return records;
}
for (const surface of surfaces) {
  test(`${surface.path} fits the product name and status labels inside the ID cell on every tab`, async ({ page }) => {
    const records = await setup(page, surface);
    const name = '【进口天然奢石】' + '全新升级双重承托餐桌 👩‍🔧 '.repeat(8);
    const sources = surface.client === 'store' ? ['supply-chain'] : [];
    const upstreamStates = sources.map(source => ({ source, state: 'recycle' }));
    await page.route(`**/api/admin/${surface.kind}`, route => route.fulfill({
      json: { code: 0, data: records.map(record => ({ ...record, name, upstreamStates })) },
    }));
    await page.reload();

    const main = page.getByRole('main');
    const header = main.getByRole('columnheader', { name: surface.kind === 'slabs' ? '大板名称/ID/编号' : '商品名称/ID' });
    const cell = main.locator('tbody tr').first().locator('.product-list-identity');
    const productName = cell.locator('.product-name');
    const localTag = cell.locator('.product-code .t-tag');
    const upstream = cell.locator('.t-space .t-tag');
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (text: string) => { document.body.dataset.copiedId = text; } },
      });
    });
    const copy = cell.getByRole('button', { name: /^复制商品 ID \d+$/ });
    const icon = copy.locator('svg');
    await expect(icon).toHaveCSS('color', 'rgba(0, 0, 0, 0.4)');
    await expect(icon).toHaveCSS('width', '10px');
    await expect(icon).toHaveCSS('height', '10px');
    await expect(copy).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await copy.click();
    const id = (await cell.locator('.product-code').innerText()).match(/ID：\s*(\d+)/)![1];
    await expect(page.locator('body')).toHaveAttribute('data-copied-id', id);
    await expect(page.getByText('复制成功', { exact: true })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(surface.path + '$'));
    const tabs = surface.client === 'admin' ? ['已上架'] : ['全部', '仓库中', '已上架', '已售完', '回收站'];
    for (const [index, tab] of tabs.entries()) {
      await page.setViewportSize({ width: index % 2 ? 1024 : 1440, height: 900 });
      if (surface.client !== 'admin') await main.locator('.t-tabs__nav-item').filter({ hasText: tab }).click();
      await expect(header).toBeVisible();
      await expect(main.locator('tbody tr')).toHaveCount(index === 0 && surface.client !== 'admin' ? 2 : 1);
      await expect(productName).toHaveText(/^【进口天然奢石】.*\.\.\.$/);
      await expect(productName).toHaveCSS('font-size', '12px');
      await expect(productName).toHaveCSS('white-space', 'nowrap');
      expect(await header.evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(344);
      if (index === 0 && surface.client !== 'admin') {
        await expect(localTag).toHaveCSS('font-size', '11px');
        const iconRight = await icon.evaluate(el => el.getBoundingClientRect().right);
        const tagLeft = await localTag.evaluate(el => el.getBoundingClientRect().left);
        expect(tagLeft - iconRight).toBeCloseTo(8, 1);
      } else await expect(localTag).toHaveCount(0);
      await expect(upstream).toHaveText(['该商品已被供应链放入回收站', '该商品已被运营放入回收站'].slice(0, sources.length));
      for (const tag of await upstream.all()) await expect(tag).toHaveCSS('font-size', '11px');
      if (sources.length === 2) {
        const [supply, operations] = await upstream.evaluateAll(tags => tags.map(tag => tag.getBoundingClientRect().toJSON()));
        const id = (await cell.locator('.product-code').boundingBox())!;
        expect(supply.x).toBeCloseTo(id.x, 0);
        expect(supply.y).toBeGreaterThanOrEqual(id.y + id.height);
        expect(operations.y).toBeCloseTo(supply.y, 0);
        expect(operations.x - supply.right).toBeCloseTo(8, 0);
        expect(operations.right).toBeLessThanOrEqual(id.x + id.width);
      }
      if (index === 0) {
        const nameText = productName.locator('span[aria-label]');
        await nameText.hover();
        const tip = page.locator('.product-name-tooltip .t-popup__content:visible').getByText(name, { exact: true });
        await expect(tip).toBeVisible();
        const labelBounds = (await nameText.boundingBox())!;
        const tipBounds = (await tip.boundingBox())!;
        expect(tipBounds.y).toBeGreaterThanOrEqual(labelBounds.y + labelBounds.height);
        await page.mouse.move(tipBounds.x + tipBounds.width / 2, tipBounds.y + tipBounds.height / 2);
        const popupStillVisible = await page.evaluate(() => new Promise<boolean>((resolve) => {
          requestAnimationFrame(() => resolve(Boolean(
            document.querySelector('.product-name-tooltip .t-popup__content')?.getClientRects().length,
          )));
        }));
        expect(popupStillVisible).toBe(false);

        await nameText.focus();
        await expect(tip).toBeVisible();
        await nameText.evaluate((element) => {
          element.closest('.t-table__content')?.dispatchEvent(new Event('scroll'));
        });
        await expect(tip).toBeHidden();
      }
    }
  });

  if (surface.client === 'admin') {
    for (const detail of [false, true]) {
      test(`${surface.path} listed products show ${detail ? 'detail and withdrawal' : 'only withdrawal'} with standard cell spacing`, async ({ page }) => {
        await page.setViewportSize({ width: 1184, height: 860 });
        const p = prefix(surface);
        await setup(page, surface, detail ? ['all'] : [
          `${p}.all.view`, `${p}.warehouse.view`, `${p}.warehouse.detail`, `${p}.selling.view`, `${p}.selling.off-shelf`,
        ]);
        const main = page.getByRole('main');
        const rows = main.locator('tbody tr');
        await expect(rows).toHaveCount(1);
        await expect(rows).toContainText('汇总商品-selling');
        await expect(rows).toContainText('本次状态操作人');
        await expect(main.locator('.t-tabs__nav-item')).toHaveCount(0);
        for (const title of ['上架人', '上架时间']) {
          await expect(main.getByRole('columnheader', { name: title, exact: true })).toBeVisible();
        }
        await expect(main.getByRole('columnheader', { name: /创建时间|入库类型|商品状态/ })).toHaveCount(0);
        await expect(main.locator('thead').getByRole('checkbox')).toHaveCount(1);
        await expect(main.getByRole('button', { name: '批量下架', exact: true })).toBeDisabled();
        const operation = rows.locator('td').filter({ has: page.locator('.table-actions') });
        await expect(operation.locator('.t-link')).toHaveText(detail ? ['详情', '下架'] : ['下架']);
        for (const cell of [main.getByRole('columnheader', { name: '操作', exact: true }), operation]) {
          await expect(cell).toHaveCSS('padding-left', '16px');
          await expect(cell).toHaveCSS('padding-right', '16px');
          await expect(cell).toHaveCSS('width', detail ? '96px' : '60px');
        }
        const gaps = await operation.evaluate(cell => {
          const box = cell.getBoundingClientRect();
          const links = [...cell.querySelectorAll('.t-link')].map(link => link.getBoundingClientRect());
          return {
            left: links[0].left - box.left,
            right: box.right - links.at(-1)!.right,
            horizontal: links.at(-1)!.left - links[0].right,
            vertical: links.at(-1)!.top - links[0].top,
          };
        });
        expect(gaps.left).toBeCloseTo(16, 0);
        expect(gaps.right).toBeCloseTo(16, 0);
        if (detail) {
          expect(gaps.vertical).toBeCloseTo(0, 0);
          expect(gaps.horizontal).toBeCloseTo(8, 0);
        }
      });
    }
    continue;
  }

  test(`${surface.path} defaults to All with real creation, ID tags and state-specific actions`, async ({ page }) => {
    await setup(page, surface);
    const main = page.getByRole('main');
    await expect(main.locator('.t-tabs__nav-item')).toHaveText([
      '全部（2）',
      '仓库中（1）',
      '已上架（1）',
      '已售完（1）',
      '回收站（1）',
    ]);
    await expect(main.locator('.t-tabs__nav-item').first()).toHaveClass(/t-is-active/);
    await expect(main.getByRole('columnheader', { name: '创建人', exact: true })).toHaveCount(surface.client === 'store' ? 0 : 1);
    await expect(main.getByRole('columnheader', { name: '创建时间', exact: true })).toBeVisible();
    await expect(main.getByRole('columnheader', { name: '序号', exact: true })).toHaveCount(0);
    if (surface.client === 'store') {
      const keys = await main.locator('thead th').evaluateAll(headers => headers.map(h => h.getAttribute('data-colkey')));
      const product = keys.indexOf('product');
      expect(keys.slice(product, product + 5)).toEqual(['product', 'warehouseEntry', 'storeCategory', 'salePrice', 'createdAt']);
    }
    for (const header of await main.locator('thead th').all())
      await expect(header).toHaveCSS('text-align', (await header.getByRole('checkbox').count()) ? 'center' : 'left');
    for (const cell of await main.locator('tbody tr').first().locator('td').all())
      await expect(cell).toHaveCSS('text-align', (await cell.getByRole('checkbox').count()) ? 'center' : 'left');
    for (const label of ['商品状态', '状态变更时间', '入库时间', '上架时间'])
      await expect(main.getByRole('columnheader', { name: label, exact: true })).toHaveCount(0);
    await expect(main.getByRole('combobox', { name: '商品状态', exact: true })).toHaveCount(0);
    const rows = main.locator('tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('汇总商品-selling');
    await expect(rows.last()).toContainText('汇总商品-warehouse');
    if (surface.client === 'store') await expect(rows.first()).not.toContainText('真实创建人');
    else await expect(rows.first()).toContainText('真实创建人');
    await expect(rows.first()).not.toContainText('本次状态操作人');
    await expect(main.locator('thead').getByRole('checkbox')).toHaveCount(1);
    await expect(main.getByRole('button', { name: '批量上架', exact: true })).toHaveCount(1);
    await expect(main.getByRole('button', { name: '批量下架', exact: true })).toHaveCount(0);
    for (const [state, label, action] of [
      ['warehouse', '仓库中', '上架'],
      ['selling', '已上架', '下架'],
    ]) {
      const row = rows.filter({ hasText: `汇总商品-${state}` });
      const product = row
        .locator(surface.kind === 'slabs' ? '.slab-code' : '.product-code')
        .filter({ hasText: 'ID：' });
      await expect(product.locator('.t-tag')).toHaveText(label);
      await expect(product.locator('.t-tag')).toHaveClass(state === 'selling' ? /t-tag--success/ : /t-tag--default/);
      await expect(row.getByText(action, { exact: true })).toBeVisible();
      await expect(row.getByText('编辑', { exact: true })).toBeVisible();
      await expect(row.getByText('删除', { exact: true })).toBeVisible();
    }
    await expect(rows.last()).toContainText('价格调整');
    await expect(rows.first()).not.toContainText('下架入库');
    const entryColumn = await main
      .getByRole('columnheader', { name: '入库类型 / 详细说明', exact: true })
      .evaluate((element) => (element as HTMLTableCellElement).cellIndex);
    await expect(rows.first().locator('td').nth(entryColumn)).toHaveText('-');
    await expect(rows.last().locator('td').nth(entryColumn)).toContainText('下架入库');
    if (surface.client === 'supply-chain')
      await expect(main.getByRole('button', { name: '发布商品', exact: true })).toBeVisible();
    if (surface.client === 'store')
      await expect(main.getByRole('button', { name: '选品中心', exact: true })).toBeVisible();
  });
  test(`${surface.path} All never grants an unauthorized state or action`, async ({ page }) => {
    await setup(page, surface, [
      `${prefix(surface)}.all.view`,
      `${prefix(surface)}.warehouse.view`,
      `${prefix(surface)}.warehouse.edit`,
    ]);
    const main = page.getByRole('main');
    const rows = main.locator('tbody tr');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('汇总商品-warehouse');
    await expect(rows.first().getByText('编辑', { exact: true })).toBeVisible();
    await expect(rows.first().getByText('上架', { exact: true })).toHaveCount(0);
    await expect(rows.first().getByText('删除', { exact: true })).toHaveCount(0);
    await expect(main.getByText('汇总商品-selling', { exact: true })).toHaveCount(0);
    await expect(main.locator('.t-tabs__nav-item')).toHaveCount(2);
  });
}

for (const surface of surfaces) {
  test(`${surface.path} deletion in All removes the row without leaving All`, async ({ page }) => {
    const records = await setup(page, surface);
    let writes = 0;
    await page.route(`**/api/admin/${surface.kind}**`, async (route) => {
      const request = route.request(),
        path = new URL(request.url()).pathname;
      if (path.endsWith('/action-check')) return route.fulfill({ json: { code: 0, data: true } });
      if (request.method() !== 'GET') {
        writes++;
        const body = request.postDataJSON();
        if (surface.kind === 'slabs') expect(path).toBe('/api/admin/slabs/901/delete');
        else {
          expect(body.target ?? body.status).toBe('recycle');
          expect(body.operation).toBeUndefined();
        }
        const row = records[1];
        row.status = row.effectiveStatus = 'recycle';
        if (surface.client === 'supply-chain') row.sourceStatus = 'recycle';
        return route.fulfill({ json: { code: 0, data: surface.kind === 'slabs' ? true : row } });
      }
      if (path === `/api/admin/${surface.kind}`) return route.fulfill({ json: { code: 0, data: records } });
      if (path.endsWith('/901')) return route.fulfill({ json: { code: 0, data: records[1] } });
      return route.fallback();
    });
    const main = page.getByRole('main');
    if (surface.client === 'admin') {
      await expect(main.getByText('删除', {exact:true})).toHaveCount(0);
      await expect(main.locator('tbody tr').filter({ hasText: '汇总商品-selling' }).getByText('下架', { exact: true })).toBeVisible();
      await expect(main.locator('tbody tr')).toHaveCount(1);
      expect(writes).toBe(0);
      return;
    }
    await main.locator('tbody tr').filter({ hasText: '汇总商品-selling' }).getByText('删除', { exact: true }).click();
    await page
      .locator('.t-dialog:visible')
      .getByRole('button', { name: /^确认删除(?:至回收站)?$/, exact: true })
      .click();
    await expect(main.locator('tbody tr').filter({ hasText: '汇总商品-selling' })).toHaveCount(0);
    await expect(main.locator('.t-tabs__nav-item').first()).toHaveClass(/t-is-active/);
    await expect(main.locator('tbody tr').filter({ hasText: '汇总商品-warehouse' })).toHaveCount(1);
    await expect(main.locator('.t-tabs__nav-item')).toHaveText([
      '全部（1）',
      '仓库中（1）',
      '已上架（0）',
      '已售完（1）',
      '回收站（2）',
    ]);
    expect(writes).toBe(1);
  });
  test(`${surface.path} All without any underlying state grant cannot display products`, async ({ page }) => {
    await setup(page, surface, [`${prefix(surface)}.all.view`]);
    await expect(page.getByRole('main').getByText('汇总商品-warehouse', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('main').getByText('汇总商品-selling', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('main').locator('.t-tabs__nav-item')).toHaveCount(0);
    const moduleName = surface.path.endsWith('slab-management')
      ? '大板管理'
      : surface.path.endsWith('accessory-management')
        ? '配件管理'
        : '成品现货管理';
    await expect(page.locator('.admin-side-menu').getByText(moduleName, { exact: true })).toHaveCount(0);
  });
}

async function enterSourceProductForm(page: Page, surface: Surface) {
  if (surface.kind !== 'slabs') {
    const picker = page.getByTestId('finished-category-picker');
    for (const name of [surface.kind === 'accessory-products' ? '配件' : '成品现货', '餐桌', '石材餐桌', '奢石餐桌']) {
      await picker.getByRole('button', { name, exact: true }).click();
    }
    await page.getByRole('button', { name: '确认，下一步', exact: true }).click();
    await expect(page.getByRole('navigation', { name: '商品信息分区导航' })).toBeVisible();
  } else {
    await expect(page.getByRole('textbox', { name: '请输入大板编号' })).toBeVisible();
  }
}
for (const surface of surfaces.filter((s) => s.client === 'supply-chain')) {
  test(`${surface.path} global publishing works across tabs and hides shelving without its grant`, async ({ page }) => {
    const p = prefix(surface);
    await setup(page, surface, [`${p}.all.view`, `${p}.warehouse.view`, `${p}.selling.view`, `${p}.publish`]);
    const main = page.getByRole('main');
    for (const label of ['全部', '仓库中', '已上架']) {
      await main.locator('.t-tabs__nav-item').filter({ hasText: label }).click();
      await expect(main.getByRole('button', { name: '发布商品', exact: true })).toBeVisible();
      await expect(main.getByRole('button', { name: '操作日志', exact: true })).toHaveCount(0);
      await expect(main.locator('tbody tr').getByText('编辑', { exact: true })).toHaveCount(0);
    }
    await main.getByRole('button', { name: '发布商品', exact: true }).click();
    await enterSourceProductForm(page, surface);
    await expect(page.getByRole('radio', { name: '立刻上架', exact: true })).toHaveCount(0);
    await expect(page.getByRole('radio', { name: '暂不上架', exact: true })).toHaveCount(0);
  });
  test(`${surface.path} shelving grant enables the list action only and never adds a publish field`, async ({ page }) => {
    const p = prefix(surface);
    await setup(page, surface, [`${p}.warehouse.view`, `${p}.publish`, `${p}.warehouse.shelf`]);
    const row = page.getByRole('main').locator('tbody tr').filter({ hasText: '汇总商品-warehouse' });
    await expect(row.getByText('上架', { exact: true })).toBeVisible();
    await page.getByRole('main').getByRole('button', { name: '发布商品', exact: true }).click();
    await enterSourceProductForm(page, surface);
    await expect(page.getByRole('radio', { name: '立刻上架', exact: true })).toHaveCount(0);
    await expect(page.getByRole('radio', { name: '暂不上架', exact: true })).toHaveCount(0);
  });
}
for (const surface of surfaces.filter((s) => s.client === 'store')) {
  test(`${surface.path} one global product-center grant works in All and warehouse`, async ({ page }) => {
    const p = prefix(surface);
    await setup(page, surface, [`${p}.all.view`, `${p}.warehouse.view`, `${p}.selling.view`, `${p}.select`]);
    const main = page.getByRole('main');
    for (const label of ['全部', '仓库中']) {
      await main.locator('.t-tabs__nav-item').filter({ hasText: label }).click();
      await expect(main.getByRole('button', { name: '选品中心', exact: true })).toBeVisible();
      await expect(main.getByRole('button', { name: '操作日志', exact: true })).toHaveCount(0);
    }
    await main.locator('.t-tabs__nav-item').filter({ hasText: '已上架' }).click();
    await expect(main.getByRole('button', { name: '选品中心', exact: true })).toHaveCount(0);
  });
}

for (const surface of surfaces) {
  test(`${surface.path} timestamp title and native triangles sort the full list before pagination`, async ({
    page,
  }) => {
    const initialFormOptions =
      surface.path === '/finished-stock-management'
        ? page
            .waitForResponse((response) => response.url().endsWith('/api/admin/finished-products/form-options'))
            .then((response) => response.finished())
        : Promise.resolve();
    const records = await setup(page, surface);
    await initialFormOptions;
    const base = records[surface.client === 'admin' ? 1 : 0];
    const timeTitle = surface.client === 'admin' ? '上架时间' : '创建时间';
    records.splice(
      0,
      records.length,
      ...Array.from({ length: 15 }, (_, i) => ({
        ...base,
        id: 950 + i,
        productId: 950 + i,
        name: `创建排序-${String(i).padStart(2, '0')}`,
        stateOperatedAt: `2026-10-${String(i + 1).padStart(2, '0')}T09:00:00`,
        createdAt: `2026-10-${String(i + 1).padStart(2, '0')}T09:00:00`,
      })),
    );
    await page.reload();
    const main = page.getByRole('main'),
      rows = main.locator('tbody tr');
    await expect(rows.first()).toContainText('创建排序-14');
    await main.locator('.t-pagination__btn-next').click();
    await expect(main.locator('.t-pagination__number.t-is-current')).toHaveText('2');
    await main.getByRole('button', { name: timeTitle, exact: true }).click();
    await expect(main.locator('.t-pagination__number.t-is-current')).toHaveText('1');
    await expect(rows.first()).toContainText('创建排序-00');
    await main.getByRole('button', { name: timeTitle, exact: true }).click();
    await expect(rows.first()).toContainText('创建排序-14');
    const header = main.getByRole('columnheader', { name: timeTitle, exact: true });
    await header.locator('.t-table__sort-icon').first().click();
    await expect(rows.first()).toContainText('创建排序-00');
    await header.locator('.t-table__sort-icon').last().click();
    await expect(rows.first()).toContainText('创建排序-14');
    if (surface.client === 'admin') return;
    await main.locator('.t-tabs__nav-item').filter({ hasText: '仓库中' }).click();
    await expect(main.getByRole('columnheader', { name: '入库时间', exact: true })).toBeVisible();
  });
}

test('warehouse entry combines full reason and detail with two-line secondary text and tooltip', async ({ page }) => {
  const surface = surfaces.find((s) => s.path === '/supply-chain/finished-stock-management')!;
  const records = await setup(page, surface);
  const full = '价格调整；' + '更新商品图片和价格后重新上架，'.repeat(30);
  await page.route(`**/api/admin/${surface.kind}`, (route) =>
    route.fulfill({
      json: { code: 0, data: [{ ...records[0], warehouseEntryDetail: full.slice('价格调整；'.length) }] },
    }),
  );
  await page.reload();
  const main = page.getByRole('main');
  const summary = main.locator('[data-entry-detail]');
  await expect(summary).toHaveText(full);
  await expect(summary).toHaveClass(/t-typography--secondary/);
  const metrics = await summary.evaluate((el) => {
    const clamp = el.querySelector('[style*="line-clamp"]') || el;
    const box = clamp.getBoundingClientRect();
    return {
      height: box.height,
      lineHeight: parseFloat(getComputedStyle(el).lineHeight),
      scrollHeight: clamp.scrollHeight,
      clamp: getComputedStyle(clamp).webkitLineClamp,
      font: parseFloat(getComputedStyle(el).fontSize),
      cellFont: parseFloat(getComputedStyle(el.closest('td')!).fontSize),
    };
  });
  expect(metrics.clamp).toBe('2');
  expect(metrics.height).toBeLessThanOrEqual(metrics.lineHeight * 2 + 1);
  expect(metrics.scrollHeight).toBeGreaterThan(metrics.height);
  expect(metrics.font).toBeLessThan(metrics.cellFont);
  const platform = main.locator('.store-text').first();
  const font = await platform.evaluate((el) => ({
    font: getComputedStyle(el).font,
    color: getComputedStyle(el).color,
  }));
  const summaryStyle = await summary.evaluate((el) => {
    const tag = el.closest('td')!.querySelector('.t-tag')!;
    const style = getComputedStyle(el);
    return {
      font: style.font,
      color: style.color,
      marginTop: style.marginTop,
      marginBottom: style.marginBottom,
      gap: el.getBoundingClientRect().top - tag.getBoundingClientRect().bottom,
    };
  });
  expect(summaryStyle.font).toBe(font.font);
  expect(summaryStyle.color).toBe(font.color);
  expect(summaryStyle.marginTop).toBe('0px');
  expect(summaryStyle.marginBottom).toBe('0px');
  expect(summaryStyle.gap).toBeLessThanOrEqual(metrics.lineHeight / 2);
  await summary.hover();
  await expect(page.locator('.t-popup__content:visible').getByText(full, { exact: true })).toBeVisible();
  const productId = main.locator('.product-code').first();
  await expect(productId).toHaveCSS('font-size', '12px');
  await expect(productId).toHaveCSS('line-height', '20px');
  await page.route(`**/api/admin/${surface.kind}`, (route) =>
    route.fulfill({ json: { code: 0, data: [{ ...records[0], warehouseEntryDetail: '调整后上架' }] } }),
  );
  await page.reload();
  await expect(summary).toHaveText('价格调整；调整后上架');
  await summary.hover();
  await expect(
    page.locator('.t-popup__content:visible').getByText('价格调整；调整后上架', { exact: true }),
  ).toHaveCount(0);
});

for (const surface of surfaces.filter(item => item.client === 'store')) {
  const p = prefix(surface);
  test(`${surface.path} keeps the warehouse entry heading fully visible on one line`, async ({ page }) => {
    await setup(page, surface);
    const main = page.getByRole('main');
    const title = '入库类型 / 详细说明';
    const header = main.getByRole('columnheader', { name: title, exact: true });
    for (const tab of ['全部', '仓库中']) {
      await main.locator('.t-tabs__nav-item').filter({ hasText: tab }).click();
      for (const width of [768, 1024, 1280, 1680]) {
        await page.setViewportSize({ width, height: 900 });
        const metrics = await header.getByText(title, { exact: true }).evaluate(label => {
          const text = document.createRange();
          const node = document.createTreeWalker(label, NodeFilter.SHOW_TEXT, {
            acceptNode: node => node.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
          }).nextNode()!;
          text.selectNodeContents(node);
          const cell = label.closest('th')!;
          const bounds = cell.getBoundingClientRect();
          const padding = getComputedStyle(cell);
          const rect = text.getBoundingClientRect();
          return {
            text: node.textContent,
            height: rect.height,
            lineHeight: parseFloat(getComputedStyle(label).lineHeight),
            leftInset: rect.left - bounds.left - parseFloat(padding.paddingLeft),
            rightInset: bounds.right - rect.right - parseFloat(padding.paddingRight),
          };
        });
        const where = `${tab} at ${width}px`;
        expect(metrics.text, where).toBe(title);
        expect(metrics.height, where).toBeLessThanOrEqual(metrics.lineHeight + 1);
        expect(metrics.leftInset, where).toBeGreaterThanOrEqual(-1);
        expect(metrics.rightInset, where).toBeGreaterThanOrEqual(-1);
      }
    }
  });

  test(`${surface.path} spaces the adjustment filter and limits it to adjustable statuses`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const records = await setup(page, surface);
    const base = '**/api/admin/' + surface.kind;
    await page.route(base, route => route.fulfill({ json: { code: 0, data: records.map(record => ({
      ...record, storeCategoryId: record.effectiveStatus === 'selling' ? 6 : 5,
    })) } }));
    await page.route(base + '/list/categories', route => route.fulfill({ json: { code: 0, data: [
      { id: 5, parentId: null, name: '家具', status: 'enabled' },
      { id: 6, parentId: 5, name: '桌椅', status: 'enabled' },
    ] } }));
    await page.reload();

    const main = page.getByRole('main');
    const checkbox = main.getByRole('checkbox', { name: '待调整分类' });
    const label = main.getByText('待调整分类', { exact: true });
    const category = main.locator('.filter-row .t-select-input');
    const checkboxControl = main.locator('.filter-fields .t-checkbox');
    await expect(checkboxControl).toBeVisible();
    const categoryBox = (await category.boundingBox())!;
    const checkboxBox = (await checkboxControl.boundingBox())!;
    expect(checkboxBox.x - categoryBox.x - categoryBox.width).toBeCloseTo(24, 0);

    await label.click();
    await main.getByRole('button', { name: '查询', exact: true }).click();
    const rows = main.locator('tbody tr');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('汇总商品-warehouse');
    for (const [tab, status] of [['已售完', 'soldOut'], ['回收站', 'recycle']]) {
      await main.locator('.t-tabs__nav-item').filter({ hasText: tab }).click();
      await expect(checkbox).toHaveCount(0);
      await expect(rows.first()).toContainText(`汇总商品-${status}`);
      await expect(rows.getByText(/^(分类层级调整|分类已停用)$/)).toHaveCount(0);
    }
    for (const tab of ['仓库中', '已上架', '全部']) {
      await main.locator('.t-tabs__nav-item').filter({ hasText: tab }).click();
      await expect(checkbox).toBeChecked();
    }
    await expect(rows).toHaveCount(1);

    // Querying on a tab without the checkbox must not apply an unsubmitted toggle.
    await label.click();
    await main.locator('.t-tabs__nav-item').filter({ hasText: '回收站' }).click();
    await main.getByRole('button', { name: '查询', exact: true }).click();
    await main.locator('.t-tabs__nav-item').filter({ hasText: '全部' }).click();
    await expect(checkbox).not.toBeChecked();
    await expect(rows).toHaveCount(1);
    await main.getByRole('button', { name: '查询', exact: true }).click();
    await expect(rows).toHaveCount(2);
  });

  for (const granted of ['warehouse', 'selling', 'both']) {
    test(`${surface.path} grants category action per tab (${granted})`, async ({ page }) => {
      const states = ['warehouse', 'selling'];
      const grants = states.filter(state => granted === 'both' || granted === state);
      await setup(page, surface, [
        p + '.all.view', ...states.map(state => p + '.' + state + '.view'),
        ...grants.map(state => p + '.' + state + '.batch-set-category'),
      ]);
      const main = page.getByRole('main');
      const action = main.getByRole('button', { name: '批量设置分类', exact: true });
      await expect(action).toHaveCount(granted === 'both' ? 1 : 0);
      for (const [state, label] of [['warehouse', '仓库中'], ['selling', '已上架']]) {
        await main.locator('.t-tabs__nav-item').filter({ hasText: label }).click();
        await expect(action).toHaveCount(grants.includes(state) ? 1 : 0);
        if (grants.includes(state)) await expect(action).toBeDisabled();
      }
    });
  }
  test(`${surface.path} selects a leaf and shows the coefficient warning before a partial batch`, async ({ page }) => {
    const records = await setup(page, surface);
    const base = '**/api/admin/' + surface.kind;
    let assigned = false;
    await page.route(base, route => route.fulfill({ json: { code: 0, data: records.map(record => ({
      ...record, storeCategoryId: assigned && record.id === 900 ? 6 : 5,
    })) } }));
    await page.route(base + '/list/categories', route => route.fulfill({ json: { code: 0, data: [
      { id: 5, parentId: null, name: '家具', status: 'enabled' },
      { id: 6, parentId: 5, name: '桌椅', status: 'enabled', coefficient: null },
      { id: 7, parentId: 5, name: '沙发', status: 'enabled', coefficient: 1.5 },
      { id: 8, parentId: 6, name: '停用分类', status: 'disabled' },
    ] } }));
    const submissions: unknown[] = [];
    await page.route(base + '/batch-set-category', route => {
      submissions.push(route.request().postDataJSON());
      assigned = true;
      return route.fulfill({ json: { code: 0, data: { total: 2, successCount: 1, failureCount: 1,
        failures: [{ id: 901, code: 'VALIDATION_FAILED', reason: '商品状态已变更' }] } } });
    });
    await page.reload();
    const main = page.getByRole('main');
    await main.getByText('待调整分类', { exact: true }).click();
    await main.getByRole('button', { name: '查询', exact: true }).click();
    await expect(main.getByText('分类层级调整', { exact: true })).toHaveCount(2);
    await main.locator('thead .t-checkbox').click();
    const action = main.getByRole('button', { name: '批量设置分类', exact: true });
    await action.click();
    const dialog = page.locator('.t-dialog:visible');
    const selectedPath = dialog.locator('.category-picker-path');
    const banner = dialog.locator('.t-alert');
    const verticalGap = async (above: Locator, below: Locator) => {
      const [upper, lower] = await Promise.all([above.boundingBox(), below.boundingBox()]);
      return lower!.y - (upper!.y + upper!.height);
    };
    const description = dialog.locator('.category-warning-description');
    await expect(description).toHaveCount(0);
    await dialog.getByRole('button', { name: '家具' }).click();
    const confirm = dialog.getByRole('button', { name: '确认批量设置分类' });
    await expect(confirm).toBeDisabled();
    await expect(description).toHaveCount(0);
    await expect.poll(() => verticalGap(selectedPath, confirm)).toBeCloseTo(32, 0);
    await expect(dialog.getByText('停用分类')).toHaveCount(0);
    await dialog.getByRole('button', { name: '桌椅' }).click();
    await expect(description).toBeVisible();
    await expect(description).toHaveText('所选分类未设置价格系数，商品移入该分类，售价保持不变');
    await expect(confirm).toBeEnabled();
    await expect(dialog.getByText('停用分类')).toHaveCount(0);
    await expect.poll(() => verticalGap(selectedPath, banner)).toBeCloseTo(16, 0);
    await expect.poll(() => verticalGap(banner, confirm)).toBeCloseTo(32, 0);
    const secondary = await selectedPath.evaluate(element => {
      const style = getComputedStyle(element);
      return { font: style.font, color: style.color };
    });
    await expect(description).toHaveCSS('font', secondary.font);
    await expect(description).toHaveCSS('color', secondary.color);
    await expect(description).toHaveCSS('font-weight', '400');
    await dialog.getByRole('button', { name: '沙发' }).click();
    await expect(description).toBeVisible();
    await expect(description).toHaveText('所选分类已设置价格系数，商品移入该分类，售价将跟随该分类所设置系数，自动重算（手动设置的售价不变，不参与重算）。');
    await dialog.getByRole('button', { name: '取消' }).click();
    expect(submissions).toEqual([]);
    await action.click();
    await dialog.getByRole('button', { name: '家具' }).click();
    await dialog.getByRole('button', { name: '桌椅' }).click();
    await confirm.click();
    await expect(dialog.getByText('成功设置分类1件，失败1件。')).toBeVisible();
    await expect(dialog.getByText('商品状态已变更')).toBeVisible();
    await expect(main.locator('tbody tr')).toHaveCount(1);
    await expect(main.locator('tbody tr').first()).toContainText('汇总商品-selling');
    await expect(main.getByText('分类层级调整', { exact: true })).toHaveCount(1);
    expect(submissions).toEqual([{ ids: expect.arrayContaining([900, 901]), tab: 'all', categoryId: 6, editVersions: { 900: 'select-900', 901: 'select-901' } }]);
  });
}
