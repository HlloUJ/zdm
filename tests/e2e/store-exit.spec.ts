import { clickOpenedDialogConfirmation, waitForOpenedDialog } from './dialog-confirmation';
import { test, expect } from '@playwright/test';
import { installAdminApiMocks } from './admin-api-mocks';
import { productWarehouseUrl } from './product-test-navigation';

test.beforeEach(async ({ page }) => {
  await installAdminApiMocks(page);
  await page.addInitScript(() => {
    localStorage.setItem('zdm-admin-token', 'store-exit-ui-test');
    localStorage.setItem(
      'zdm-admin-user',
      JSON.stringify({
        id: 1,
        name: '测试运营',
        phone: '',
        clientCode: 'admin',
        roles: ['SUPER_ADMIN'],
        permissions: ['all'],
        dataPermission: 'all',
      }),
    );
  });
});

test('store exit confirms the server plan and reports pending cleanup separately from database deletion', async ({
  page,
}) => {
  let deleted = false;
  let polls = 0;
  await page.route('**/api/admin/stores/2/purge-result', route => {
    expect(route.request().method()).toBe('GET');
    polls++;
    return route.fulfill({ json: { code: 0, data: {
      operationId: 'isolated-ui-operation', storeId: 2, databaseStatus: 'CLEARED',
      cleanupStatus: 'COMPLETE', pendingTasks: 0, retained: [],
    } } });
  });
  await page.route('**/api/admin/stores?scope=*', async (route) => {
    if (deleted && new URL(route.request().url()).searchParams.get('scope') === 'archived') {
      await route.fulfill({ json: { code: 0, data: [] } });
    } else await route.fallback();
  });
  await page.route('**/api/admin/stores/2?planHash=*', async (route) => {
    expect(route.request().method()).toBe('DELETE');
    expect(new URL(route.request().url()).searchParams.get('planHash')).toBe('reviewed-store-plan');
    deleted = true;
    await route.fulfill({
      json: {
        code: 0,
        data: {
          operationId: 'isolated-ui-operation',
          storeId: 2,
          databaseStatus: 'CLEARED',
          cleanupStatus: 'PENDING',
          pendingTasks: 2,
          retained: ['共享商品及其他组织数据保留'],
        },
      },
    });
  });
  await page.goto(productWarehouseUrl('/tenant-store-management'));
  await page.getByRole('main').getByText('已归档', { exact: true }).click();
  await page.locator('tbody tr').filter({ hasText: '已归档门店' }).getByText('彻底删除', { exact: true }).click();
  await expect(page.getByText('是否彻底删除门店“已归档门店”？', { exact: true })).toBeVisible();
  await expect(page.getByText('将删除门店和本店的经营数据', { exact: true })).toBeVisible();
  expect(deleted).toBe(false);
  await clickOpenedDialogConfirmation(page.locator('.zdm-admin-confirm-dialog:visible'), '确认彻底删除');
  await expect(page.getByText('门店“已归档门店”已删除', { exact: true })).toBeVisible();
  await expect(page.getByText('正在处理', { exact: true })).toBeVisible();
  await expect(page.getByText('你可以关闭此窗口。如需人工核查，下次进入门店管理时会提醒你。', { exact: true })).toBeVisible();
  await expect(page.getByText('已清理本店的经营数据', { exact: true })).toBeVisible();
  await expect(page.getByText('清理已完成', { exact: true })).toBeVisible({ timeout: 10000 });
  expect(polls).toBe(1);
  expect(deleted).toBe(true);
  await expect(page.locator('tbody tr').filter({ hasText: '已归档门店' })).toHaveCount(0);
});

test('an ineligible preflight blocks deletion without opening its confirmation', async ({ page }) => {
  let writes = 0;
  await page.route('**/api/admin/stores/*/purge-preview', (route) =>
    route.fulfill({ json: { code: 0, data: { blockers: ['有未解决的跨组织引用'], eligible: false } } }),
  );
  page.on('request', (request) => {
    if (request.url().includes('/api/admin/stores/') && request.method() === 'DELETE') writes++;
  });
  await page.goto(productWarehouseUrl('/tenant-store-management'));
  await page.getByRole('main').getByText('已归档', { exact: true }).click();
  await page.locator('tbody tr').filter({ hasText: '已归档门店' }).getByText('彻底删除', { exact: true }).click();
  await expect(page.getByText(/有未解决的跨组织引用/)).toBeVisible();
  await expect(page.getByRole('button', { name: '确认彻底删除', exact: true })).toHaveCount(0);
  expect(writes).toBe(0);
});

for (const state of ['COMPLETE', 'ATTENTION'] as const) {
  test(`store deletion separates account outcomes and reports ${state}`, async ({ page }) => {
    const toDelete = state === 'COMPLETE' ? 0 : 2;
    await page.route('**/api/admin/stores/2/purge-preview', (route) =>
      route.fulfill({
        json: {
          code: 0,
          data: {
            storeId: 2,
            storeName: '12312',
            planHash: 'account-plan',
            counts: { accounts_retained: 1, accounts_delete: toDelete },
            retained: ['共享商品及其他组织数据保留'],
            eligible: true,
            blockers: [],
          },
        },
      }),
    );
    await page.route('**/api/admin/stores/2?planHash=*', (route) => {
      expect(route.request().method()).toBe('DELETE');
      expect(new URL(route.request().url()).searchParams.get('planHash')).toBe('account-plan');
      return route.fulfill({
        json: {
          code: 0,
          data: {
            operationId: 'account-test',
            storeId: 2,
            databaseStatus: 'CLEARED',
            cleanupStatus: state,
            pendingTasks: state === 'COMPLETE' ? 0 : 1,
            retained: ['共享商品及其他组织数据保留'],
          },
        },
      });
    });
    await page.goto(productWarehouseUrl('/tenant-store-management'));
    await page.getByRole('main').getByText('已归档', { exact: true }).click();
    const row = page.locator('tbody tr').filter({ hasText: '已归档门店' });
    await row.getByText('彻底删除', { exact: true }).click();
    const prompt = page.locator('.t-dialog:visible').filter({ hasText: '是否彻底删除门店“12312”？' });
    await expect(prompt).toContainText('1 个关联账号、共享商品、库存和其他门店的数据。');
    if (toDelete) await expect(prompt).toContainText('还将一并删除 2 个仅由本店使用的账号。');
    else await expect(prompt).not.toContainText('还将一并删除');
    await expect(prompt.getByText(/本次删除不清理备份/)).toBeHidden();
    await prompt.getByText('查看其他保留说明').click();
    await expect(prompt.getByText(/本次删除不清理备份/)).toBeVisible();
    await prompt.getByRole('button', { name: '确认彻底删除' }).click();
    const result = page.locator('.t-dialog:visible').filter({ hasText: '门店“12312”已删除' });
    await expect(result).toContainText('已清理本店的经营数据');
    await expect(result).toContainText(state === 'COMPLETE' ? '清理已完成' : '还有事项需要人工核查');
    await expect(result).toContainText(state === 'COMPLETE' ? '无需其他操作' : '请联系管理员核对，无需再次删除');
    await expect(result).not.toContainText('剩下的由系统自动处理');
    await expect(result.getByText(/本次删除不清理备份/)).toBeHidden();
    await result.getByText('查看其他保留说明').click();
    await expect(result.getByText(/平台保留必要的安全记录/)).toBeVisible();
  });
}

test('closing while processing leaves the warning unread and re-entry shows each affected store once', async ({ page }) => {
  const notices = [
    { operationId: 'op-A', storeId: 2, storeName: '已归档门店', cleanupStatus: 'ATTENTION' },
    { operationId: 'op-B', storeId: 3, storeName: '另一家门店', cleanupStatus: 'ATTENTION' },
  ];
  const seen: string[] = [];
  let writes = 0;
  let failed = false;
  await page.route('**/api/admin/stores/purge-follow-ups', route =>
    route.fulfill({ json: { code: 0, data: failed ? notices.filter(row => !seen.includes(row.operationId)) : [] } }),
  );
  await page.route('**/api/admin/stores/*/purge-result/seen?*', route => {
    expect(route.request().method()).toBe('POST');
    const url = new URL(route.request().url());
    const id = url.searchParams.get('operationId')!;
    expect(url.pathname).toBe('/api/admin/stores/' + notices.find(n => n.operationId === id)!.storeId + '/purge-result/seen');
    seen.push(id);
    return route.fulfill({ json: { code: 0, data: true } });
  });
  await page.route('**/api/admin/stores/2?planHash=*', route => {
    expect(route.request().method()).toBe('DELETE');
    writes++;
    return route.fulfill({ json: { code: 0, data: {
      ...notices[0], cleanupStatus: 'PENDING', databaseStatus: 'CLEARED', retained: [], pendingTasks: 1,
    } } });
  });
  await page.goto(productWarehouseUrl('/tenant-store-management'));
  await page.getByRole('main').getByText('已归档', { exact: true }).click();
  await page.locator('tbody tr').filter({ hasText: '已归档门店' }).getByText('彻底删除', { exact: true }).click();
  await clickOpenedDialogConfirmation(page.locator('.zdm-admin-confirm-dialog:visible'), '确认彻底删除');
  const dialog = page.locator('.t-dialog:visible').filter({ hasText: '已清理本店的经营数据' });
  await waitForOpenedDialog(dialog);
  await expect(dialog.getByText('正在处理', { exact: true })).toBeVisible();
  await dialog.locator('.t-dialog__close').click();
  await expect(dialog).toHaveCount(0);
  expect(seen).toEqual([]);

  failed = true;
  await page.reload();
  for (const notice of notices) {
    await expect(dialog).toContainText('门店“' + notice.storeName + '”已删除');
    await waitForOpenedDialog(dialog);
    await expect(dialog.getByText('还有事项需要人工核查')).toBeVisible();
    await dialog.locator('.t-dialog__close').click();
    await expect.poll(() => seen.includes(notice.operationId)).toBe(true);
  }
  await expect(dialog).toHaveCount(0);
  expect(seen).toEqual(['op-A', 'op-B']);
  const refreshed = page.waitForResponse('**/api/admin/stores/purge-follow-ups');
  await page.reload();
  await refreshed;
  await expect(page.getByRole('main').getByText('已归档', { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(writes).toBe(1);
});
