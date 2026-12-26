import { expect, test, type Page } from '@playwright/test';
import { installAdminApiMocks } from './admin-api-mocks';
import { installAdminApiMocks as installAccessoryMocks } from './accessory-api-mocks';

const modules = [
  ['finished-stock', 'finished-products', '成品现货定价'],
  ['accessory', 'accessory-products', '配件定价'],
  ['slab', 'slabs', '大板定价'],
] as const;

async function prepare(page: Page, module: string, resource: string, canRead: boolean) {
  await (resource === 'accessory-products' ? installAccessoryMocks : installAdminApiMocks)(page);
  if (resource !== 'slabs') {
    await page.route('**/api/admin/' + resource + '/attribute-template-options', route =>
      route.fulfill({ json: { code: 0, data: [] } }));
  }
  const prefix = 'supply-chain.' + module + '-pricing';
  const grants = [prefix + '.all.view', prefix + '.all.price'];
  if (canRead) grants.push(prefix + '.operation-log.view');
  await page.addInitScript((permissions) => {
    localStorage.setItem('zdm-admin-token', 'dev-token');
    localStorage.setItem('zdm-admin-user', JSON.stringify({
      id: 1, clientCode:'supply-chain', roles:['EMPLOYEE'], permissions, name:'定价测试', dataPermission:'all',
    }));
  }, grants);
  await page.route('**/api/admin/' + resource + '/pricing', route =>
    route.fulfill({json:{code:0,data:[]}}));
  await page.route('**/api/admin/' + resource + '/price-level-options', route =>
    route.fulfill({json:{code:0,data:[]}}));
  await page.route('**/api/admin/slabs/form-options', route =>
    route.fulfill({json:{code:0,data:{varieties:[],origins:[],textures:[],colors:[],grades:[],warehouses:[]}}}));
  return '/supply-chain/' + module + '-pricing';
}

for (const [module, resource, title] of modules) {
  test(title + '按规格或大板平铺，按 ID 搜索并核对前后价格', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const path = await prepare(page,module,resource,true);
    const slab = resource === 'slabs';
    const rows = (slab ? [0] : [701,702]).map(skuId => ({
      id: 952, productId: 190047, skuId:skuId || null, name:'洞石白',
      label: slab ? '3200 × 1600 × 18 mm' : skuId === 701 ? '小号' : '中号',
      serialNo: slab ? 'YDJ-788' : null, operatorName:'操作甲', operatedAt:'2026-12-26T02:28:36',
    }));
    const search = slab ? 'YDJ-788' : '702';
    const changes = [{field:'指导价',before:{amount:5400,rate:3,source:'auto'},after:{amount:5760,rate:3.2,source:'manual'}}];
    const api = '**/api/admin/pricing-logs/' + resource;
    await page.route(api + '?*', async route => {
      const params = new URL(route.request().url()).searchParams;
      const keyword = params.get('keyword');
      const records = keyword === search ? rows.slice(-1) : !keyword || keyword === '190047' ? rows : [];
      await route.fulfill({json:{code:0,data:{records,total:records.length}}});
    });
    await page.route(api + '/952' + (slab ? '' : '?skuId=702'), route =>
      route.fulfill({json:{code:0,data:{...rows.at(-1),changes}}}));
    await page.goto(path);
    const openLogs = page.getByRole('main').getByText('操作日志',{exact:true});
    await expect(openLogs).toBeVisible();
    await expect(page.locator('.pricing-records')).toHaveCount(0);
    await openLogs.click();
    const drawer = page.locator('.t-drawer--open');
    await expect(drawer.getByText(title + '操作日志')).toBeVisible();
    const table = drawer.locator('.pricing-records');
    await expect(page.getByRole('main').locator('.pricing-records')).toHaveCount(0);
    await expect(table.locator('thead th')).toHaveText(slab ?
      ['大板信息','大板编号 / 尺寸','操作人','操作时间','操作'] : ['商品信息','规格信息','操作人','操作时间','操作']);
    await expect(drawer.getByText('操作类型')).toHaveCount(0);
    const keyword = drawer.getByPlaceholder(slab ? /大板名称.*商品ID.*大板编号/ : /商品名称.*商品ID.*规格ID/);
    await keyword.fill('190047');
    await drawer.getByRole('button',{name:'查询'}).click();
    await expect(table.locator('tbody tr')).toHaveCount(rows.length);
    await keyword.fill(search);
    await keyword.press('Enter');
    await expect(table.getByText('2026-12-26 10:28',{exact:true})).toHaveCount(1);
    await table.getByText('详情',{exact:true}).click();
    const detail = page.locator('.t-dialog:visible');
    await expect(detail.getByText(title + '操作详情')).toBeVisible();
    await expect(detail).toContainText(search);
    await expect(detail).not.toContainText('701');
    await expect(detail).toContainText('5,760.00');
    await expect(detail).toContainText('系数 3.20');
    await expect(detail.locator('.is-auto[aria-label="跟随配置"]')).toBeDisabled();
    await expect(detail.locator('.is-manual[aria-label="手工价格"]')).toBeDisabled();
    await detail.locator('.t-dialog__footer button').click();
    await expect(keyword).toHaveValue(search);
    await keyword.fill('无匹配');
    await keyword.press('Enter');
    await expect(table).toContainText('暂无符合条件的操作日志');
    await drawer.getByRole('button',{name:'重置'}).click();
    await expect(table.locator('tbody tr')).toHaveCount(rows.length);
    await page.keyboard.press('Escape');
    await expect(page.locator('.pricing-records')).toHaveCount(0);
    await expect(openLogs).toBeVisible();
    await openLogs.click();
    await expect(table.locator('tbody tr')).toHaveCount(rows.length);
    await expect(keyword).toHaveValue('');
    expect(errors).toEqual([]);
  });

  test(title + '普通和全屏模式中保存、操作日志、全屏开关依次排列', async ({ page }) => {
    const path = await prepare(page, module, resource, true);
    const item = {
      id: 190047, name: '洞石白', status: 'warehouse', pricingStatus: 'pending', costPrice: 10,
      serialNo: 'YDJ-788', markupPrices: [], guidePrices: [], attributes: [],
      variants: [{ id: 701, variantLabel: '小号', displayMode: 'single', costPrice: 10, stock: 1 }],
    };
    await page.route('**/api/admin/' + resource + '/pricing', route =>
      route.fulfill({ json: { code: 0, data: [item] } }));
    await page.goto(path);
    const actions = page.locator('.sheet-board .zdm-admin-list-toolbar__auxiliary');
    const buttons = actions.getByRole('button');
    for (const toggle of ['全屏显示', '退出全屏']) {
      const screen = actions.getByRole('button', { name: toggle, exact: true });
      await expect(screen).toBeVisible();
      await expect(buttons).toHaveText(['保存', '操作日志', '']);
      const [save, logs, expand] = await buttons.evaluateAll(elements =>
        elements.map(el => el.getBoundingClientRect().x));
      expect(save).toBeLessThan(logs);
      expect(logs).toBeLessThan(expand);
      await screen.click();
    }
    await expect(actions.getByRole('button', { name: '全屏显示' })).toBeVisible();
  });

  test(title + '仅有定价权限时不加载日志', async ({page}) => {
    let calls = 0;
    page.on('request', request => { if (request.url().includes('/admin/pricing-logs/')) calls++; });
    const path = await prepare(page,module,resource,false);
    // The empty table can render while the page is still loading its initial permissions and filters.
    const paths = ['/api/admin/' + resource + '/pricing'];
    if (resource !== 'slabs') paths.push('/api/admin/' + resource + '/form-options');
    const ready = paths.map(pathname => page.waitForResponse(
      response => new URL(response.url()).pathname === pathname && response.ok(),
    ));
    await page.goto(path);
    for (const response of ready) await (await response).finished();
    await expect(page.getByRole('main').locator('.t-table').first()).toBeVisible();
    await expect(page.getByRole('main').getByText('操作日志',{exact:true})).toHaveCount(0);
    expect(calls).toBe(0);
  });
}
