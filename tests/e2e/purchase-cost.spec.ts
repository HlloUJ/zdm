import { expect, test, type Page } from '@playwright/test';

const products = [
  { path: 'finished-stock-cost', kind: 'finished', title: '成品现货成本价管理' },
  { path: 'accessory-cost', kind: 'accessory', title: '配件成本价管理' },
  { path: 'slab-cost', kind: 'slab', title: '大板成本价管理' },
];

async function prepare(page: Page, readonly = false, logKinds: string[] = [], extraPermissions: string[] = []) {
  await page.addInitScript(permissions => {
    localStorage.setItem('zdm-admin-token', 'dev-token');
    localStorage.setItem('zdm-admin-user', JSON.stringify({
      clientCode: 'supply-chain', id: 10, name: '采购甲', roles: ['OPERATOR'], permissions, dataPermission: 'all',
    }));
  }, [
    ...(readonly ? ['supply-chain.accessory-cost.view'] :
      products.flatMap(p => ['view','save'].map(action => 'supply-chain.' + p.path + '.' + action))),
    ...products.filter(p => logKinds.includes(p.kind)).map(p => 'supply-chain.' + p.path + '.operation-log.view'),
    ...extraPermissions,
  ]);
  await page.route('**/api/admin/auth/contexts', route => route.fulfill({ json: { code: 0, data: [] } }));
  await page.route('**/api/open/media/*', route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"/>',
  }));
  const writes: { kind: string; edits: unknown }[] = [];
  const changed = new Map<string,number>();
  await page.route('**/api/admin/purchase-costs/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const kind = url.pathname.split('/').at(-1)!;
    if (request.method() === 'PUT') {
      const edits = request.postDataJSON();
      writes.push({ kind, edits });
      changed.set(kind, edits[0].costPrice);
      return route.fulfill({ json: { code: 0, data: 1 } });
    }
    const slab = kind === 'slab';
    const records = [101,102,103].map((id,i) => ({
      id, productId: slab ? id : 71, label: '款式' + i, name: '首图样例', serialNo: 'A-' + id,
      lengthMm: 3200, widthMm: 1600, thicknessMm: 18, specImage: { url: '/api/open/media/variant' },
      costPrice: i === 0 ? changed.get(kind) ?? null : i === 1 ? 0 : 1000, revision: 4,
      modifiedBy: i === 0 && changed.has(kind) ? '采购甲' : null,
    })).filter(r => String(r.id).includes(url.searchParams.get('keyword') || ''));
    const missing = records.filter(r => r.costPrice == null);
    const photos = Object.fromEntries(records.map(r => [r.productId, '/api/open/media/first-' + r.productId]));
    return route.fulfill({ json: { code: 0, data: { total: records.length, page: 1, missing: missing.length, photos,
      records: url.searchParams.get('missing') === 'true' ? missing : records } } });
  });
  return writes;
}

// TDesign's async detail drawer takes focus when it mounts, including after reload.
async function waitForCostEditor(page: Page) {
  await expect(page.locator('.t-drawer:not(.t-drawer--open) .t-drawer__header')
    .filter({ hasText: '商品详情' })).toBeAttached();
}

for (const product of products) {
  test(product.title + '刷新或切换到其他菜单再返回，只显示上次保存的成本价', async ({ page }) => {
    const writes = await prepare(page, false, [], ['supply-chain.warehouse-management.view']);
    await page.route('**/api/admin/warehouses', route => route.fulfill({ json: { code: 0, data: [] } }));
    await page.goto('/supply-chain/' + product.path);
    const board = page.locator('.cost-board');
    const price = board.locator('[data-cost-key="101"] [role=textbox]');
    const save = board.getByRole('button', { name: '保存', exact: true });
    const pending = board.locator('.dirty-text');
    const search = board.locator('.cost-search input');
    const editPrice = async (value: string) => {
      await waitForCostEditor(page);
      await expect(price).toBeEditable();
      await price.focus();
      await expect(price).toBeFocused();
      await price.pressSequentially(value);
      await expect(price).toBeFocused();
      await price.blur();
      await expect(price).toHaveText(Number(value).toFixed(2));
      await expect(pending).toHaveText('1 项未保存');
      await expect(save).toBeEnabled();
    };
    const expectSaved = async () => {
      await expect(price).toHaveText('365.50');
      await expect(board.locator('.sheet-value.dirty')).toHaveCount(0);
      await expect(pending).toBeEmpty();
      await expect(save).toBeDisabled();
      expect(writes).toHaveLength(1);
    };
    await expect(board.locator('.cost-grid [role=textbox]')).toHaveText(['', '0.00', '1,000.00']);
    await expect(pending).toBeEmpty();
    await expect(save).toBeDisabled();
    await editPrice('365.50');
    await save.click();
    await expect(board.getByText('采购甲')).toBeVisible();
    await expectSaved();

    await editPrice('1');
    await search.fill('103');
    await expect(price).toHaveCount(0);
    await expect(board.locator('[data-cost-key="103"] [role=textbox]')).toHaveText('1,000.00');
    await search.clear();
    await expect(price).toHaveText('1.00');
    await expect(price).toHaveClass(/dirty/);
    await expect(pending).toHaveText('1 项未保存');
    await page.reload();
    await expectSaved();

    await editPrice('2');
    await expect(pending).toHaveText('1 项未保存');
    await page.locator('.side-nav').getByText('库存地址管理', { exact: true }).click();
    await expect(page).toHaveURL(/\/supply-chain\/warehouse-management$/);
    await expect(board).toHaveCount(0);
    await page.goBack();
    await expectSaved();
  });

  test(product.title + '按行预览商品，长内容撑宽抽屉，关闭保留草稿与全屏', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    const writes = await prepare(page);
    const slab = product.kind === 'slab';
    const long = '天然石材长度与表面纹路'.repeat(6);
    await page.route('**/api/admin/purchase-costs/' + product.kind + '/products/*/items/*', route => {
      const [parent,, item] = new URL(route.request().url()).pathname.split('/').slice(-3);
      const id = Number(item);
      expect(Number(parent)).toBe(slab ? id : 71);
      const value = id === 101 ? '短值' : long;
      const data = slab ? {
        slab: { id, name: '采购大板', code: 'A-' + id, blockNo: value, variety: '洞石',
          lengthMm: 3200, widthMm: 1600, thicknessMm: 18, scanImageUrl: '/api/open/media/scan' },
      } : {
        product: { id: 71, name: '餐桌', category: '家具 / 餐桌', detail: '<p>天然纹理</p>',
          attributes: Array.from({ length: 6 }, (_, i) => ({
            attributeId: i + 1, attributeName: '商品属性' + (i + 1) + '（共享）', value: i ? '选项' + i : value,
          })) },
        sku: { id, variantLabel: '款式' + id, displayMode: 'single', salesAttributes: { color: '白色', size: '中号' },
          specImage: { url: '/api/open/media/spec-' + id } },
        labels: {},
      };
      return route.fulfill({ json: { code: 0, data } });
    });
    await page.goto('/supply-chain/' + product.path);
    const board = page.locator('.cost-board');
    const header = board.locator('thead th');
    await expect(header.last()).toHaveText('操作');
    const style = await header.first().evaluate(th => {
      const { backgroundColor, color, borderTopLeftRadius } = getComputedStyle(th);
      return { backgroundColor, color, borderTopLeftRadius };
    });
    await expect(header.last()).toHaveCSS('background-color', style.backgroundColor);
    await expect(header.last()).toHaveCSS('color', style.color);
    await expect(header.last()).toHaveCSS('border-top-right-radius', style.borderTopLeftRadius);
    const first = board.locator('[data-cost-key="101"] [role=textbox]');
    await waitForCostEditor(page);
    await first.fill('188');
    await first.blur();
    await expect(first).toHaveText('188.00');
    await expect(board).toContainText('1 项未保存');
    await board.getByRole('button', { name: '全屏显示' }).click();
    await expect(board).toHaveClass(/expanded/);
    await expect(first).toHaveText('188.00');
    await board.getByLabel('查看商品详情 101').click();
    const drawer = page.locator('.t-drawer--open');
    const panel = drawer.locator('.t-drawer__content-wrapper');
    await expect(drawer).toContainText('短值');
    await expect(drawer).toContainText(slab ? '大板编号 A-101' : '规格ID 101');
    await expect(drawer).toContainText(slab ? '5.12 ㎡' : '家具 / 餐桌');
    const basic = drawer.locator('[data-group="basic"]');
    await expect(basic.locator('tr')).toHaveCount(3);
    await expect(basic.locator('tr').first().locator('.field-label')).toHaveCount(2);
    if (!slab) {
      const summary = drawer.locator('.spec-summary');
      await expect(summary.locator('.spec-value')).toHaveText('款式101');
      await expect.poll(() => summary.evaluate(section => {
        const title = section.querySelector('h5')!.getBoundingClientRect();
        const value = section.querySelector('.spec-value')!.getBoundingClientRect();
        return value.left > title.right && value.top < title.bottom && value.bottom > title.top;
      })).toBe(true);
      await expect(drawer.locator('[data-group="sales"] tr')).toHaveCount(1);
      await expect(drawer.locator('[data-group="sales"] .field-value')).toHaveText(['白色', '中号']);
    }
    await expect.poll(() => basic.locator('table').evaluate(table => table.scrollWidth - table.clientWidth)).toBe(0);
    await expect(drawer.locator('.product-photo img').first()).toHaveAttribute('src',
      '/api/open/media/' + (slab ? 'scan' : 'spec-101'));
    await expect(drawer).not.toContainText(/指导价|门店拿货价|成本价/);
    const shortWidth = (await panel.boundingBox())!.width;
    expect(shortWidth).toBeGreaterThanOrEqual(700);
    await drawer.locator('.product-photo').first().click();
    await expect(page.locator('.zdm-media-preview img')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.zdm-media-preview img')).not.toBeVisible();
    await expect(drawer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await board.getByLabel('查看商品详情 102').click();
    await expect(drawer).toContainText(long);
    await expect(drawer).not.toContainText('短值');
    await expect.poll(async () => (await panel.boundingBox())!.width).toBeGreaterThan(shortWidth);
    expect((await panel.boundingBox())!.width).toBeLessThanOrEqual(1552);
    await expect(basic.locator('tr')).toHaveCount(3);
    await expect(basic.locator('tr').first().locator('.field-value')).toHaveCount(2);
    await page.mouse.click(24, 300);
    await expect(drawer).toHaveCount(0);
    await expect(board).toHaveClass(/expanded/);
    await expect(first).toHaveText('188.00');
    await expect(board).toContainText('1 项未保存');
    expect(writes).toEqual([]);
  });
}

test('只读账号关闭加载中的详情会取消请求，失败后重开只显示当前规格', async ({ page }) => {
  const writes = await prepare(page, true);
  const api = '**/api/admin/purchase-costs/accessory/products/71/items/';
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(api + '101', async route => {
    await pending;
    await route.fulfill({ json: { code: 0, data: { product: { id: 71, name: '上一条', detail: '', attributes: [] },
      sku: { id: 101, variantLabel: '旧规格' }, labels: {} } } });
  });
  await page.route(api + '102', route => route.fulfill({ status: 403, json: { code: 403, message: '无权查看该商品' } }));
  await page.route(api + '103', route => route.fulfill({ json: { code: 0, data: {
    product: { id: 71, name: '当前配件', detail: '', attributes: [] }, sku: { id: 103, variantLabel: '新规格' }, labels: {},
  } } }));
  await page.goto('/supply-chain/accessory-cost');
  const board = page.locator('.cost-board');
  await expect(board.getByRole('button', { name: '保存' })).toHaveCount(0);
  const drawer = page.locator('.t-drawer--open');
  const started = page.waitForRequest(api + '101');
  await board.getByLabel('查看商品详情 101').click();
  await started;
  await expect(drawer.getByText('商品详情', { exact: true })).toBeVisible();
  const aborted = page.waitForEvent('requestfailed', request => request.url().endsWith('/items/101'));
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await board.getByLabel('查看商品详情 102').click();
  await expect(drawer.locator('.t-alert')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await board.getByLabel('查看商品详情 103').click();
  await expect(drawer).toContainText('新规格');
  release();
  expect((await aborted).failure()?.errorText).toContain('ABORTED');
  await expect(drawer).not.toContainText('旧规格');
  await expect(drawer).toContainText('规格ID 103');
  expect(writes).toEqual([]);
});

test('01 逐行录入使用商品首图，跨品类丢弃草稿，分品类保存且不提交售价', async ({ page }) => {
  const writes = await prepare(page);
  await page.goto('/supply-chain/finished-stock-cost');
  const menu = page.locator('.side-nav');
  const cell = page.locator('.cost-grid [role=textbox]');
  const save = page.getByRole('button',{ name: '保存',exact: true });
  const main = page.getByRole('main');
  await expect(menu.getByText('商品定价',{exact:true})).toHaveCount(0);
  await expect(menu.locator('.menu-level-three-item')).toHaveText(products.map(p => p.title));
  for (const [i, product] of products.entries()) {
    if (i) await menu.getByText(product.title, { exact: true }).click();
    await expect(main.locator('th')).toHaveText([
      product.kind === 'slab' ? '大板名称 / 商品ID' : '商品名称 / 商品ID',
      product.kind === 'slab' ? '大板编号 / 尺寸' : '销售规格 / 规格ID',
      '成本价（元）','最后修改人','最后修改时间','操作',
    ]);
    await expect(cell).toHaveCount(3);
    await expect(main.locator('.t-pagination__select input')).toHaveValue('10 条/页');
    await expect(main.getByRole('button', { name: '操作日志' })).toHaveCount(0);
    const grid = main.locator('.cost-grid');
    for (const selector of ['th', '.product-title', '.spec-title', '.meta', '.secondary', '.sheet-value:not(.blank)']) {
      await expect(grid.locator(selector).first()).toHaveCSS('font-size', '12px');
    }
    await expect(grid.locator('.product-title').first()).toHaveCSS('font-weight', '400');
    await expect(grid.locator('.spec-title').first()).toHaveCSS('font-weight', '600');
    await expect(grid.locator('.product-title').first()).toHaveCSS('line-height', '22px');
    await expect(cell.nth(1)).toHaveText('0.00');
    for (let row=0;row<3;row++) {
      await expect(main.locator('.cost-photo img').nth(row)).toHaveAttribute('src',
        '/api/open/media/first-' + (product.kind === 'slab' ? 101 + row : 71));
    }
    await waitForCostEditor(page);
    await cell.first().click();
    await page.keyboard.type(i === 0 ? '0' : '128.65');
    await page.keyboard.press('Enter');
    await expect(cell.nth(1)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cell.nth(2)).toBeFocused();
    await cell.nth(2).fill('1');
    await cell.nth(1).fill('25');
    await expect(main.locator('.dirty-text')).toHaveText('3 项未保存');
    await expect(save).toBeEnabled();
  }
  expect(writes).toHaveLength(0);
  for (const [i,product] of products.entries()) {
    await menu.getByText(product.title, { exact: true }).click();
    await expect(main.locator('.cost-board')).toHaveAttribute('aria-label', product.title);
    await expect(cell).toHaveText(['', '0.00', '1,000.00']);
    await expect(main.locator('.sheet-value.dirty')).toHaveCount(0);
    await expect(main.locator('.dirty-text')).toBeEmpty();
    await expect(save).toBeDisabled();
    expect(writes).toHaveLength(i);
    await waitForCostEditor(page);
    await cell.first().fill(i === 0 ? '0' : '128.65');
    await cell.first().blur();
    await expect(cell.first()).toHaveText(i === 0 ? '0.00' : '128.65');
    await main.getByText('未填写 1').click();
    await expect(cell).toHaveCount(1);
    await expect(cell.first()).toHaveText(i === 0 ? '0.00' : '128.65');
    await save.click();
    await expect(main.getByText('未填写 0')).toBeVisible();
    await expect(cell).toHaveCount(0);
    await expect(save).toBeDisabled();
    expect(writes[i]).toEqual({ kind: product.kind, edits: [
      { id: 101, productId: i === 2 ? 101 : 71, previous: null, revision: 4, costPrice: i === 0 ? 0 : 128.65 },
    ] });
  }
  await main.getByText('全部大板 3').click();
  await main.locator('.cost-search input').fill('101');
  await expect(cell).toHaveCount(1);
  await expect(main.getByText('采购甲')).toBeVisible();
  await main.getByRole('button', { name: '全屏显示' }).click();
  await expect(main.locator('.cost-board.expanded')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(main.locator('.cost-board.expanded')).toHaveCount(0);
});

test('采购查看身份只能读已获授权的品类', async ({ page }) => {
  const writes = await prepare(page,true);
  await page.goto('/supply-chain/slab-cost');
  await expect(page).toHaveURL(/\/supply-chain\/accessory-cost$/);
  await expect(page.locator('.side-nav .menu-level-three-item')).toHaveText(['配件成本价管理']);
  const cell = page.locator('.cost-grid [role=textbox]').first();
  await expect(cell).toHaveAttribute('aria-readonly','true');
  await expect(page.getByRole('button',{name:'保存',exact:true})).toHaveCount(0);
  expect(writes).toHaveLength(0);
});

test('采购日志按品类授权，抽屉查询与详情沿用商品定价，保留成本草稿和全屏状态', async ({ page }) => {
  const writes = await prepare(page, false, products.map(p => p.kind));
  const queries: URL[] = [];
  await page.route('**/api/admin/purchase-costs/*/logs**', async route => {
    const url = new URL(route.request().url());
    const kind = url.pathname.split('/')[4];
    const slab = kind === 'slab';
    if (url.pathname.endsWith('/logs/87')) {
      return route.fulfill({ json: { code: 0, data: {
        before: slab ? 0 : null, after: slab ? 1320.5 : 0,
      } } });
    }
    queries.push(url);
    const row = { id: 87, name: '白色餐桌', productId: 71, skuId: slab ? null : 101,
      label: slab ? '3200 × 1600 × 18 mm' : '规格甲', serialNo: slab ? 'YDJ-101' : null,
      operatedAt: '2026-12-25T16:01:00', operatorName: '采购甲' };
    const empty = url.searchParams.get('keyword') === '无记录';
    return route.fulfill({ json: { code: 0, data: {
      records: empty ? [] : [row], total: empty ? 0 : 1, photos: { 71: '/api/open/media/first-71' },
    } } });
  });
  await page.goto('/supply-chain/finished-stock-cost');
  const main = page.getByRole('main');
  const drawer = page.locator('.t-drawer--open');
  const table = drawer.locator('.pricing-records');
  const dialog = page.locator('.t-dialog:visible');
  const open = main.getByRole('button', { name: '操作日志', exact: true });
  const cell = main.locator('.cost-cell [role=textbox]').first();
  const toolbar = main.locator('.zdm-admin-list-toolbar__auxiliary');
  for (const [i,product] of products.entries()) {
    if (i) await page.locator('.side-nav').getByText(product.title, { exact: true }).click();
    const slab = product.kind === 'slab';
    await expect(toolbar.getByRole('button')).toHaveText(['保存', '操作日志', '']);
    await waitForCostEditor(page);
    await cell.click();
    await page.keyboard.type('71.25');
    await page.keyboard.press('Enter');
    await main.getByRole('button', { name: '全屏显示' }).click();
    await expect(toolbar.getByRole('button')).toHaveText(['保存', '操作日志', '']);
    const count = queries.length;
    await open.click();
    await expect(drawer.getByText(product.title + '操作日志')).toBeVisible();
    await expect(table.locator('thead th')).toHaveText(slab ?
      ['大板信息','大板编号 / 尺寸','操作人','操作时间','操作'] : ['商品信息','规格信息','操作人','操作时间','操作']);
    await expect(table.getByText('2026-12-26 00:01')).toBeVisible();
    await expect(table.locator('img')).toHaveAttribute('src','/api/open/media/first-71');
    expect(queries).toHaveLength(count + 1);
    expect(queries.at(-1)?.pathname).toBe('/api/admin/purchase-costs/' + product.kind + '/logs');
    const keyword = drawer.getByPlaceholder(slab ? /大板名称.*商品ID.*大板编号/ : /商品名称.*商品ID.*规格ID/);
    const search = slab ? 'YDJ-101' : '101';
    await keyword.fill(search);
    await drawer.getByPlaceholder('请输入操作人').fill('采购甲');
    await keyword.press('Enter');
    await expect.poll(() => queries.at(-1)?.searchParams.get('keyword')).toBe(search);
    expect(queries.at(-1)?.searchParams.get('operatorName')).toBe('采购甲');
    await table.getByText('详情', { exact: true }).click();
    await expect(dialog.getByText(product.title + '操作详情')).toBeVisible();
    await expect(dialog.locator('.comparison tbody td')).toHaveText(['成本价', slab ? '0.00' : '未填写', slab ? '1,320.50' : '0.00']);
    await expect(dialog).not.toContainText('系数');
    await expect(dialog).not.toContainText('指导价');
    await dialog.locator('.t-dialog__footer button').click();
    await expect(keyword).toHaveValue(search);
    await keyword.fill('无记录');
    await drawer.getByRole('button', { name: '查询' }).click();
    await expect(table).toContainText('暂无符合条件的操作日志');
    await drawer.getByRole('button', { name: '重置' }).click();
    await expect(table.getByText('详情', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(cell).toHaveText('71.25');
    await main.getByRole('button', { name: '退出全屏' }).click();
  }
  expect(writes).toHaveLength(0);
});

test('成本价保存与日志查看分别授权，未授权品类不发起日志请求', async ({ page }) => {
  await prepare(page, false, ['accessory']);
  let queries = 0;
  page.on('request', req => { if (req.url().includes('/logs')) queries++; });
  await page.goto('/supply-chain/finished-stock-cost');
  const main = page.getByRole('main');
  await expect(main.locator('.cost-cell')).toHaveCount(3);
  await expect(main.getByRole('button',{ name: '操作日志' })).toHaveCount(0);
  await page.locator('.side-nav').getByText('配件成本价管理', {exact:true}).click();
  await expect(main.getByRole('button',{ name: '操作日志' })).toBeVisible();
  await page.locator('.side-nav').getByText('大板成本价管理', {exact:true}).click();
  await expect(main.getByRole('button',{ name: '操作日志' })).toHaveCount(0);
  expect(queries).toBe(0);
});

test('成本价主列表默认每页 10 条，翻页和切换条数会请求对应记录', async ({ page }) => {
  await prepare(page);
  const data = Array.from({ length: 56 }, (_, i) => ({
    id: i + 1, productId: 71, name: '分页样品', label: '规格' + (i + 1), costPrice: null, revision: 0,
  }));
  await page.route('**/api/admin/purchase-costs/finished?*', route => {
    const params = new URL(route.request().url()).searchParams;
    const current = Number(params.get('page')), size = Number(params.get('pageSize'));
    const records = data.slice((current - 1) * size, current * size);
    return route.fulfill({ json: { code: 0, data: { records, total: 56, missing: 56, page: current, photos: {} } } });
  });
  await page.goto('/supply-chain/finished-stock-cost');
  const pager = page.locator('main .t-pagination');
  const rows = page.locator('.cost-grid .spec-title');
  await expect(pager.locator('.t-pagination__select input')).toHaveValue('10 条/页');
  await expect(pager.locator('.t-pagination__total')).toHaveText('共 56 条数据');
  await expect(rows).toHaveText(data.slice(0, 10).map(item => item.label));
  const price = page.locator('[data-cost-key="1"] [role=textbox]');
  await waitForCostEditor(page);
  await price.fill('89');
  await pager.locator('.t-pagination__btn-next').click();
  await expect(rows).toHaveText(data.slice(10, 20).map(item => item.label));
  await expect(page.locator('.cost-board .dirty-text')).toHaveText('1 项未保存');
  await pager.locator('.t-pagination__select').click();
  const options = page.locator('.t-select-option:visible');
  await expect(options).toHaveText(['10 条/页', '20 条/页', '50 条/页']);
  await options.filter({ hasText: '20 条/页' }).click();
  await expect(pager.locator('.t-pagination__select input')).toHaveValue('20 条/页');
  await expect(rows).toHaveText(data.slice(0, 20).map(item => item.label));
  await expect(price).toHaveText('89.00');
  await expect(price).toHaveClass(/dirty/);
});

test('三类成本价输入框宽度与商品定价金额框一致，普通和全屏模式按视口切换', async ({ page }) => {
  await prepare(page);
  await page.setViewportSize({ width: 1745, height: 860 });
  await page.goto('/supply-chain/finished-stock-cost');
  const main = page.getByRole('main');
  const cells = main.locator('.cost-grid .cost-cell .sheet-value');
  const expectCentered = async () => {
    await expect(cells).toHaveText(['', '0.00', '1,000.00']);
    for (const cell of [cells.first(), cells.nth(1), cells.last()]) {
      await expect(cell).toHaveCSS('height', '32px');
      await expect(cell).toHaveCSS('padding-top', '6px');
      await expect(cell).toHaveCSS('line-height', '20px');
      await expect(cell).toHaveCSS('padding-bottom', '6px');
    }
    await expect(cells.last()).toHaveCSS('text-align', 'right');
  };
  for (const [i, product] of products.entries()) {
    if (i) await page.locator('.side-nav').getByText(product.title, { exact: true }).click();
    await expect(main.locator('.cost-board')).toHaveAttribute('aria-label', product.title);
    await expect(cells.first()).toHaveCSS('width', '92px');
    await expectCentered();
    await expect(cells.nth(1)).toHaveCSS('width', '92px');
    await main.getByRole('button', { name: '全屏显示' }).click();
    await expect(cells.first()).toHaveCSS('width', '79px');
    await expectCentered();
    await expect(cells.nth(1)).toHaveCSS('width', '79px');
    await page.setViewportSize({ width: 1880, height: 860 });
    await expect(cells.nth(1)).toHaveCSS('width', '92px');
    await page.setViewportSize({ width: 1879, height: 860 });
    await expect(cells.nth(1)).toHaveCSS('width', '79px');
    await main.getByRole('button', { name: '退出全屏' }).click();
    await page.setViewportSize({ width: 1280, height: 860 });
    await expect(cells.nth(1)).toHaveCSS('width', '92px');
    await page.setViewportSize({ width: 1745, height: 860 });
  }
});
