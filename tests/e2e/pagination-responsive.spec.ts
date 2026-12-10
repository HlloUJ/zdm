import { productWarehouseUrl } from './product-test-navigation';
import { expect, test, type Page } from '@playwright/test';
import { installAdminApiMocks } from './admin-api-mocks';
import { installPaymentNameMocks } from './store-payment-name-mocks';

async function setup(page: Page, store = false, paymentNames: string[] = []) {
  await installAdminApiMocks(page);
  if (store) {
    await installPaymentNameMocks(page, paymentNames);
    await page.route('**/api/admin/auth/contexts', (route) =>
      route.fulfill({
        json: {
          code: 0,
          data: [{ identityId: 7, tenantId: 1, storeId: 2, identityType: 'store_admin', clientCode: 'admin' }],
        },
      }),
    );
  }
  await page.addInitScript((store) => {
    localStorage.setItem('zdm-admin-token', 'pagination-regression');
    localStorage.setItem(
      'zdm-admin-user',
      JSON.stringify({
        id: store ? 7 : 1,
        identityId: store ? 7 : 1,
        name: '分页测试',
        clientCode: 'admin',
        roles: ['SUPER_ADMIN'],
        permissions: ['all'],
        dataPermission: 'all',
        ...(store ? { tenantId: 1, storeId: 2, storeType: 'cityPartner' } : {}),
      }),
    );
  }, store);
}

async function choosePageSize(page: Page, size: 10 | 20 | 50, expectedOptions?: string[]) {
  const pager = page.locator('main .t-pagination:visible').first();
  await pager.locator('.t-pagination__select').click();
  const options = page.locator('.t-select-option:visible');
  if (expectedOptions) await expect(options).toHaveText(expectedOptions);
  const option = options.filter({ hasText: new RegExp(`^${size} 条/页$`) });
  await expect(option).toBeVisible();
  // Wait for the native Popup animation so the pointer cannot land on the row below it.
  await expect(option).toHaveCSS('opacity', '1');
  await page.waitForTimeout(400);
  await option.click();
  await expect(pager.locator('.t-pagination__select input')).toHaveValue(`${size} 条/页`);
}

for (const width of [1366, 768, 390]) {
  test(`public pagination stays inside the viewport at ${width}px without resizing native buttons`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    await page.route('**/api/admin/roles', (route) =>
      route.fulfill({
        json: {
          code: 0,
          data: Array.from({ length: 90 }, (_, index) => ({
            id: index + 10,
            name: `角色${index}`,
            code: `role-${index}`,
            dataScope: 'all',
            functionPermissions: 'all',
            status: 'enabled',
            createdAt: '2026-10-01T10:00:00',
          })),
        },
      }),
    );
    await page.goto(productWarehouseUrl('/role-management'));
    const pager = page.locator('main .t-pagination');
    await expect(pager).toBeVisible();
    await expect(page.locator('.zdm-admin-list-layout__pagination')).toHaveCSS('padding', '16px');
    await expect
      .poll(() =>
        pager.evaluate((el) =>
          [el, ...el.querySelectorAll('.t-pagination__btn, .t-pagination__select')].every((control) => {
            const box = control.getBoundingClientRect();
            return box.left >= 0 && box.right <= innerWidth;
          }),
        ),
      )
      .toBe(true);
    await expect(pager.locator('.t-pagination__btn-next')).toHaveCSS('height', '32px');
    await expect(pager.locator('.t-pagination__btn-next')).toHaveCSS('width', '32px');
  });

  test(`order tables keep independent page sizes and correct totals at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page, true);
    await page.goto(productWarehouseUrl('/store/order-management/sales'));
    await expect(page.getByText(/^XS\d{13}$/).first()).toBeVisible();
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((key) => key.startsWith('zdm-order-prototype-v1:'))!;
      const state = JSON.parse(localStorage.getItem(key)!);
      const original = state.orders.find((order: { status: string }) => order.status === 'pending');
      state.orders = Array.from({ length: 30 }, (_, index) => ({
        ...structuredClone(original),
        id: `XS${String(index + 1).padStart(13, '0')}`,
        plans: [
          {
            id: `plan${index}`,
            sku: original.lines[0].sku,
            source: 'local',
            route: 'store',
            quantity: 1,
            shipped: 0,
            received: 0,
            voided: false,
          },
        ],
        logs: Array.from({ length: 25 }, (_, logIndex) => ({
          id: `log${logIndex}`,
          at: '2026-10-01T10:00:00',
          actor: '分页测试',
          action: `分页日志${logIndex}`,
          before: '{}',
          after: '{}',
        })),
      }));
      localStorage.setItem(key, JSON.stringify(state));
    });
    const pager = page.locator('main .t-pagination');
    const table = page.locator('main .t-table:has(.t-pagination)');
    await page.goto(productWarehouseUrl('/store/order-management/fulfillment'));
    await expect(pager.locator('.t-pagination__total')).toHaveText('共 30 条数据');
    await expect(table.locator('tbody > tr')).toHaveCount(10);
    await pager.locator('.t-pagination__btn-next').click();
    await expect(pager.locator('.t-pagination__number.t-is-current')).toHaveText('2');
    await pager.locator('.t-pagination__btn-prev').click();
    await choosePageSize(page, 20);
    await expect(table.locator('tbody > tr')).toHaveCount(20);

    await page.goto(productWarehouseUrl('/store/order-management/sales'));
    await page.getByRole('button', { name: '详情', exact: true }).first().click();
    await expect(page.getByRole('main').getByText('金额计算过程', { exact: true })).toBeVisible();
    await expect(pager.locator('.t-pagination__total')).toHaveText('共 25 条数据');
    await expect(table.locator('tbody > tr')).toHaveCount(5);
    await pager.locator('.t-pagination__btn-next').click();
    await expect(table.getByText('分页日志5', { exact: true })).toBeVisible();
    await pager.locator('.t-pagination__btn-prev').click();
    await choosePageSize(page, 20);
    await expect(table.locator('tbody > tr')).toHaveCount(20);
  });

  test(`store payment configuration defaults to 10 and pages the matching records at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const paymentNames = Array.from({ length: 55 }, (_, index) => `款项${index + 1}`);
    await setup(page, true, paymentNames);
    await page.goto('/store/order-management/settings');

    const pager = page.locator('main .t-pagination');
    const table = page.locator('main .t-table:has(.t-pagination)');
    await expect(table.getByRole('columnheader').first()).toHaveText('序号');
    const cells = table.locator('tbody > tr');
    const numbers = cells.locator('td:first-child');
    const nameIndex = await table.getByRole('columnheader', { name: '名称', exact: true })
      .evaluate((header) => (header as HTMLTableCellElement).cellIndex);
    const names = cells.locator(`td:nth-child(${nameIndex + 1})`);
    const newestFirst = [...paymentNames].reverse();
    await expect(pager.locator('.t-pagination__select input')).toHaveValue('10 条/页');
    await expect(pager.locator('.t-pagination__total')).toHaveText('共 55 条数据');
    await expect(names).toHaveText(newestFirst.slice(0, 10));

    for (const size of [20, 50, 10] as const) {
      await choosePageSize(page, size, ['10 条/页', '20 条/页', '50 条/页']);
      await expect(names).toHaveText(newestFirst.slice(0, size));
      await pager.locator('.t-pagination__btn-next').click();
      await expect(pager.locator('.t-pagination__number.t-is-current')).toHaveText('2');
      const nextPage = newestFirst.slice(size, 2 * size);
      await expect(names).toHaveText(nextPage);
      await expect(numbers).toHaveText(nextPage.map((_, i) => String(size + i + 1)));
      await expect(pager.locator('.t-pagination__total')).toHaveText('共 55 条数据');
      await pager.locator('.t-pagination__btn-prev').click();
      await expect(names).toHaveText(newestFirst.slice(0, size));
      await expect(numbers.first()).toHaveText('1');
    }
  });
}

test('attribute rows continue across pages with the separate pager', async ({ page }) => {
  await setup(page);
  const records = Array.from({ length: 12 }, (_, index) => ({
    id: 100 + index,
    name: `测试属性${index + 1}`,
    scope: 'shared',
    valueType: 'text',
    status: 'enabled',
  }));
  await page.route('**/api/admin/product-attributes', (route) => route.fulfill({ json: { code: 0, data: records } }));
  await page.goto('/product-attribute?scope=shared');
  const table = page.locator('main table');
  await expect(table.getByRole('columnheader').first()).toHaveText('序号');
  const numbers = table.locator('tbody tr > td:first-child');
  await expect(numbers).toHaveText(records.slice(0, 10).map((_, i) => String(i + 1)));
  await page.locator('main .t-pagination__btn-next').click();
  await expect(numbers).toHaveText(['11', '12']);
  await expect(table.locator('tbody tr').first()).toContainText('测试属性11');
});

test('组合套装标准分页按所选容量取数，保留正常页码并回退越界页', async ({ page }) => {
  await setup(page, true);
  const bundles = Array.from({ length: 51 }, (_, i) => ({
    id: i + 1, createdAt: '2026-12-01T10:00:00', shelf: 'warehouse', members: [],
  }));
  const hits = [1, 2].map((id) => ({
    product: { id: 'service:' + id, displayId: String(id), kind: '服务', name: '安装' + id, sourceStatus: '启用', price: null },
    matches: id === 1 ? bundles.slice(0, 2) : bundles.slice(2, 3),
  }));
  await page.route('**/api/admin/store-bundles/suggestions?**', (route) => {
    const keyword = new URL(route.request().url()).searchParams.get('keyword') ?? '';
    const suggestions = hits.map(({ product }) => product).filter((product) => product.name.includes(keyword));
    return route.fulfill({ json: { code: 0, data: suggestions } });
  });
  await page.route('**/api/admin/store-bundles/page?**', (route) => {
    const query = new URL(route.request().url()).searchParams;
    const size = Number(query.get('pageSize')), offset = (Number(query.get('page')) - 1) * size;
    const isSearch = query.get('keyword') === '安装' && query.get('tab') !== 'recycle';
    const rows = isSearch || query.get('tab') === 'recycle' ? [] : bundles;
    return route.fulfill({ json: { code: 0, data: { context: 'store-2', page: {
      bundles: rows.slice(offset, offset + size), hits: isSearch ? hits.slice(offset, offset + size) : [],
      total: isSearch ? hits.length : rows.length, counts: { all: bundles.length, warehouse: bundles.length, selling: 0, recycle: 0 },
    } } } });
  });
  await page.route('**/api/admin/store-bundles/actions', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ action: 'delete', ids: [51] });
    bundles.pop();
    return route.fulfill({ json: { code: 0, data: { successCount: 1, failures: [] } } });
  });
  await page.goto('/store/bundle-management');
  const pager = page.locator('main .zdm-admin-pagination');
  const total = pager.locator('.t-pagination__total');
  const current = pager.locator('.t-pagination__number.t-is-current');
  const rows = page.locator('.bh-members-row');
  const all = page.getByRole('checkbox', { name: '全选本页套装' });
  await expect(pager).toHaveCSS('padding', '16px');
  await expect(pager.locator('.t-pagination__select input')).toHaveValue('10 条/页');
  await expect(total).toHaveText('共 51 条数据');
  await expect(rows).toHaveCount(10);
  await pager.locator('.t-pagination__btn-next').click();
  await expect(page.getByRole('checkbox', { name: '选择套装 11', exact: true })).toBeVisible();
  await page.locator('thead .t-checkbox__input').click();
  await expect(all).toBeChecked();
  await choosePageSize(page, 20, ['10 条/页', '20 条/页', '50 条/页']);
  await expect(current).toHaveText('2');
  await expect(rows).toHaveCount(20);
  await expect(page.getByRole('checkbox', { name: '选择套装 21', exact: true })).toBeVisible();
  await expect(all).not.toBeChecked();
  await pager.locator('.t-pagination__btn-next').click();
  await expect(current).toHaveText('3');
  await choosePageSize(page, 50);
  await expect(current).toHaveText('2');
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: '删除', exact: true }).click();
  await page.locator('.zdm-admin-confirm-dialog .t-dialog__footer button').last().click();
  await expect(current).toHaveText('1');
  await expect(total).toHaveText('共 50 条数据');
  await expect(rows).toHaveCount(50);

  await choosePageSize(page, 10);
  await pager.locator('.t-pagination__btn-next').click();
  await expect(current).toHaveText('2');
  await page.getByPlaceholder('请输入商品名称/ID').fill('安装');
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect(current).toHaveText('1');
  await expect(total).toHaveText('共 2 条数据');
  await expect(page.locator('.bh-hit-summary')).toHaveCount(2);
  await expect(rows).toHaveCount(3);
  await page.getByRole('button', { name: '重置', exact: true }).click();
  await expect(total).toHaveText('共 50 条数据');
  await pager.locator('.t-pagination__btn-next').click();
  await expect(current).toHaveText('2');
  await page.getByText('回收站（0）', { exact: true }).click();
  await expect(total).toHaveText('共 0 条数据');
  await expect(current).toHaveText('1');
  await expect(rows).toHaveCount(0);

  await page.getByText('全部（50）', { exact: true }).click();
  await expect(total).toHaveText('共 50 条数据');
  let releasePage!: () => void;
  const delayed = new Promise<void>((resolve) => { releasePage = resolve; });
  const secondPage = (url: URL) => url.pathname.endsWith('/store-bundles/page')
    && url.searchParams.get('tab') === 'all' && url.searchParams.get('page') === '2';
  await page.route(secondPage, async (route) => { await delayed; await route.fallback(); }, { times: 1 });
  const started = page.waitForRequest((request) => secondPage(new URL(request.url())));
  const finished = page.waitForResponse((response) => secondPage(new URL(response.url())));
  await pager.locator('.t-pagination__btn-next').click();
  await started;
  await page.getByText('回收站（0）', { exact: true }).click();
  await expect(current).toHaveText('1');
  await expect(page.getByText('全部（50）', { exact: true })).toBeVisible();
  releasePage();
  await finished;
  await expect(total).toHaveText('共 0 条数据');
  await expect(rows).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 850 });
  await expect(pager.locator('.t-pagination')).toHaveCSS('display', 'grid');
  expect(await pager.locator('.t-pagination__select').evaluate((el) => {
    const box = el.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth;
  })).toBe(true);
});
