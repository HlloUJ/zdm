import { expect, test, type Locator } from '@playwright/test';

import { installAdminApiMocks } from './admin-api-mocks';

async function checkPriceLabels(dialog: Locator) {
  const labels = dialog.locator('.t-form__label').filter({ hasText: '价格系数' });
  await expect(labels).toHaveCount(3);
  for (const label of await labels.all()) {
    const gap = await label.evaluate((column) => {
      if (!(column instanceof HTMLElement)) throw new Error('价格系数标签应为 HTML 元素');
      const end = column.querySelector('label')!.getBoundingClientRect().right;
      const input = column.parentElement!.querySelector('.t-input')!.getBoundingClientRect().left;
      // The opening transition scales both client rectangles, but not the CSS padding.
      const scale = column.getBoundingClientRect().width / column.offsetWidth;
      return (input - end) / scale - parseFloat(getComputedStyle(column).paddingRight);
    });
    expect(gap).toBeGreaterThanOrEqual(-1);
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('zdm-admin-token', 'dev-token');
    window.localStorage.setItem(
      'zdm-admin-user',
      JSON.stringify({
        id: 1,
        name: '韩健',
        phone: '19900009901',
        roles: ['SUPER_ADMIN'],
        permissions: ['all'],
        dataPermission: 'all',
      }),
    );
  });
  await installAdminApiMocks(page);
});

test('manages store levels under tenant store base data', async ({ page }) => {
  await page.goto('/store-level-management');
  const main = page.getByRole('main');
  const baseDataMenu = page.locator('.menu-level-two').filter({ hasText: '门店基础数据' });

  await expect(baseDataMenu.locator('.menu-level-three-item')).toHaveText(['门店级别管理']);
  await expect(main.locator('.t-breadcrumb')).toHaveCount(0);
  await expect(main.getByRole('row').filter({ hasText: '1级' }).first()).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: '2级' }).first()).toBeVisible();
  await expect(main.getByText('级别编码', { exact: true })).toHaveCount(0);

  await main.getByRole('button', { name: '新增', exact: true }).click();
  const dialog = page.locator('.t-dialog').filter({ hasText: '新增门店级别' });
  await expect(dialog.getByText('级别编码', { exact: true })).toHaveCount(0);
  await expect(dialog.locator('.t-input-number')).toHaveCount(0);
  await expect(dialog.locator('.t-form__label--required')).toHaveCount(4);
  await checkPriceLabels(dialog);
  await dialog.getByPlaceholder('请输入级别名称').fill('4级');
  await dialog.getByRole('button', { name: '确认新增' }).click();
  for (const type of ['成品', '配件', '大板']) {
    await expect(dialog.getByText('请输入' + type + '价格系数', { exact: true })).toBeVisible();
  }
  for (const type of ['成品','配件','大板']) {
    await dialog.getByPlaceholder('请输入' + type + '价格系数').fill('1.25');
  }
  await dialog
    .getByRole('button', {
      name: /^确认(?:新增|保存|(?:批量)?(?:下架|调整归属)|配置权限|业务开通|添加属性|邀请员工)$/,
      exact: true,
    })
    .click();
  await expect(page.getByText('已新增“4级”', { exact: true })).toBeVisible();

  await main.getByRole('row').filter({ hasText: '1级' }).first().getByText('编辑', { exact: true }).click();
  const editDialog = page.locator('.t-dialog').filter({ hasText: '编辑门店级别' });
  await expect(editDialog.locator('.t-input-number')).toHaveCount(0);
  await expect(editDialog.getByText('级别编码', { exact: true })).toHaveCount(0);
});

test('loads only enabled store levels when creating a store', async ({ page }) => {
  await page.goto('/tenant-store-management');
  const main = page.getByRole('main');
  await main.getByRole('button', { name: '新增', exact: true }).click();
  const dialog = page.locator('.t-dialog').filter({ hasText: '新增' });
  await dialog.locator('.t-form__item').filter({ hasText: '门店级别' }).getByPlaceholder('请选择门店级别').click();
  const options = page.locator('.t-select__dropdown:visible');
  await expect(options.getByText('1级', { exact: true })).toBeVisible();
  await expect(options.getByText('2级', { exact: true })).toBeVisible();
  await expect(options.getByText('3级', { exact: true })).toHaveCount(0);
});

test('shows the reference blocker before opening the store level delete confirmation', async ({ page }) => {
  await page.route('**/api/admin/store-levels/1/delete-preview', async (route) => {
    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      headers: { 'X-Zdm-Operation-Blocked': 'true' },
      body: JSON.stringify({ code: 400, message: '该门店级别已被门店引用，不能删除', data: null }),
    });
  });

  await page.goto('/store-level-management');
  const row = page.getByRole('main').getByRole('row').filter({ hasText: '1级' }).first();
  await row.getByText('删除', { exact: true }).click();

  await expect(page.getByText('该门店级别已被门店引用，不能删除', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '确认删除', exact: true })).toHaveCount(0);
});

test('allows disabling a referenced store level after the precheck', async ({ page }) => {
  await page.route('**/api/admin/store-levels/1/disable-preview', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ code: 0, message: 'ok', data: true }),
    });
  });

  await page.goto('/store-level-management');
  const row = page.getByRole('main').getByRole('row').filter({ hasText: '1级' }).first();
  await row.getByText('停用', { exact: true }).click();

  await expect(page.locator('.zdm-admin-confirm-dialog:visible')).toContainText(
    '停用后，新增门店无法选择该级别，但已关联该门店级别的商家、及商品，仍可正常运营。',
  );
  await expect(page.getByRole('button', { name: '确认停用', exact: true })).toBeVisible();
});

test('hides store level operations without their permissions', async ({ page }) => {
  await page.addInitScript(() =>
    window.localStorage.setItem(
      'zdm-admin-user',
      JSON.stringify({
        id: 30,
        name: '店铺级别只读管理员',
        phone: '15926620030',
        roles: ['STORE_LEVEL_VIEWER'],
        permissions: ['admin.tenant.store-level-management.view'],
        dataPermission: 'all',
      }),
    ),
  );
  await page.goto('/store-level-management');
  const main = page.getByRole('main');
  await expect(main.getByText('1级', { exact: true })).toBeVisible();
  await expect(main.getByRole('button', { name: '新增', exact: true })).toHaveCount(0);
  await expect(main.locator('.table-actions .t-link')).toHaveCount(0);
});

for (const all of [false, true]) {
  test((all ? '三项同时调价' : '仅配件调价') + '只需一次确认保存，且仅提交变更系数', async ({ page }) => {
    const coefficients = { finished: 1.1, accessory: 1.2, slab: 2 };
    const record = { id: 11, name: '城市中心店', status: 'disabled', storeCount: 0, coefficients };
    await page.route('**/api/admin/store-levels', route => route.fulfill({ json: { code: 0, data: [record] } }));
    const requests: string[] = [];
    const writes: unknown[] = [];
    await page.route('**/api/admin/store-levels/11**', route => {
      const request = route.request();
      requests.push(request.method() + ' ' + new URL(request.url()).pathname);
      if (request.method() === 'PUT') writes.push(request.postDataJSON());
      return route.fulfill({ json: { code: 0, data: record } });
    });
    await page.goto('/store-level-management');
    await page.getByRole('row').filter({ hasText: '城市中心店' }).getByText('编辑').click();
    const dialog = page.locator('.t-dialog:visible').filter({ hasText: '编辑门店级别' });
    await checkPriceLabels(dialog);
    await expect(page.getByText('待核实', { exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('checkbox')).toHaveCount(0);
    await dialog.getByPlaceholder('请输入成品价格系数').fill(all ? '3' : '1.10');
    await dialog.getByPlaceholder('请输入配件价格系数').fill(all ? '3' : '1.65');
    if (all) await dialog.getByPlaceholder('请输入大板价格系数').fill('3');
    await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.zdm-admin-confirm-dialog:visible')).toHaveCount(0);
    expect(requests).toEqual(['PUT /api/admin/store-levels/11']);
    expect(writes).toEqual([expect.objectContaining({
      coefficients: all ? { finished: 3, accessory: 3, slab: 3 } : { accessory: 1.65 },
      previousCoefficients: all ? coefficients : { accessory: 1.2 },
    })]);
  });
}
