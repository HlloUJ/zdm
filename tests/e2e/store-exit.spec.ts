import { expectCenteredLoading } from './button-loading';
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
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  let writes = 0;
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
    writes++;
    await delayed;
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
  const progress = page.getByRole('progressbar', { name: '门店删除进度' });
  const finalTitle = page.getByText('门店“已归档门店”已删除', { exact: true });
  await expect(progress).toBeVisible();
  await expect(progress).not.toHaveAttribute('value');
  await expect(page.getByText('正在清理这家门店的经营数据，请稍候。')).toBeVisible();
  await expect(page.getByRole('button', { name: '确认彻底删除', exact: true })).toBeHidden();
  await expect(finalTitle).toBeHidden();
  await expect.poll(() => writes).toBe(1);
  release();
  await expect(page.getByText('经营数据已清理，正在核对删除结果。')).toBeVisible();
  await expect(progress).toBeVisible();
  await expect(finalTitle).toBeHidden();
  await expect(page.getByText('已清理本店的经营数据', { exact: true })).toBeHidden();
  await expect(page.getByText('清理已完成', { exact: true })).toBeVisible({ timeout: 10000 });
  await expect(finalTitle).toBeVisible();
  await expect(progress).toBeHidden();
  await expect(page.getByText('已清理本店的经营数据', { exact: true })).toBeVisible();
  expect(writes).toBe(1);
  expect(polls).toBe(1);
  expect(deleted).toBe(true);
  await expect(page.locator('tbody tr').filter({ hasText: '已归档门店' })).toHaveCount(0);
});

test('store deletion preflight keeps the row and restore action in place', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/admin/stores/2/purge-preview', async route => {
    await pending;
    await route.fallback();
  });
  await page.goto(productWarehouseUrl('/tenant-store-management'));
  await page.getByRole('main').getByText('已归档', { exact: true }).click();
  const row = page.locator('tbody tr').filter({ hasText: '已归档门店' });
  const remove = row.getByText('彻底删除', { exact: true });
  const restore = row.getByText('恢复运营', { exact: true });
  await expect(restore).toBeVisible();
  const before = await remove.boundingBox();
  const neighbor = await restore.boundingBox();
  const rowBox = await row.boundingBox();
  try {
    await remove.click();
    await expectCenteredLoading(remove, before);
    expect(await restore.boundingBox()).toEqual(neighbor);
    expect(await row.boundingBox()).toEqual(rowBox);
  } finally {
    release();
  }
  await expect(page.getByText('是否彻底删除门店“已归档门店”？', { exact: true })).toBeVisible();
  await expect(remove.locator('.t-loading')).toHaveCount(0);
  expect(await remove.boundingBox()).toEqual(before);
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
    await clickOpenedDialogConfirmation(prompt, '确认彻底删除');
    const result = page.locator('.t-dialog:visible').filter({ hasText: '门店“12312”已删除' });
    await expect(result).toContainText('已清理本店的经营数据');
    await expect(result).toContainText(state === 'COMPLETE' ? '清理已完成' : '还有事项需要人工核查');
    await expect(result).toContainText(state === 'COMPLETE' ? '无需其他操作' : '请联系管理员核对，无需再次删除');
    await expect(result).not.toContainText('剩下的由系统自动处理');
    await expect(result).not.toContainText('正在处理');
    await expect(page.getByRole('progressbar')).toHaveCount(0);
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
  const progressDialog = page.locator('.t-dialog:visible').filter({ hasText: '正在删除门店“已归档门店”' });
  await waitForOpenedDialog(progressDialog);
  await expect(progressDialog.getByText('经营数据已清理，正在核对删除结果。')).toBeVisible();
  await expect(progressDialog.getByText(/下次进入门店管理时会提醒你/)).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await progressDialog.locator('.t-dialog__close').click();
  await expect(progressDialog).toHaveCount(0);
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

test('a failed delete closes progress, keeps the store and never opens a success dialog', async ({ page }) => {
  await page.route('**/api/admin/stores/2?planHash=*', route =>
    route.fulfill({ status: 400, json: { code: 400, message: '门店资料已变更，请重新核对' } }),
  );
  await page.goto(productWarehouseUrl('/tenant-store-management'));
  await page.getByRole('main').getByText('已归档', { exact: true }).click();
  const row = page.locator('tbody tr').filter({ hasText: '已归档门店' });
  await row.getByText('彻底删除', { exact: true }).click();
  await clickOpenedDialogConfirmation(page.locator('.zdm-admin-confirm-dialog:visible'), '确认彻底删除');
  await expect(page.getByText(/门店资料已变更，请重新核对/)).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByText('已清理本店的经营数据')).toBeHidden();
  await expect(row).toBeVisible();
});

test('dismissing a slow submission neither resends the delete nor consumes its late warning', async ({ page }) => {
  let release!: () => void;
  const response = new Promise<void>(resolve => { release = resolve; });
  let writes = 0;
  let reads = 0;
  await page.route('**/api/admin/stores/*/purge-result/seen?*', route => {
    reads++;
    return route.fulfill({ json: { code: 0, data: true } });
  });
  await page.route('**/api/admin/stores/2?planHash=*', async route => {
    writes++;
    await response;
    return route.fulfill({ json: { code: 0, data: {
      operationId: 'late', storeId: 2, databaseStatus: 'CLEARED', cleanupStatus: 'ATTENTION',
      pendingTasks: 1, retained: [],
    } } });
  });
  await page.goto(productWarehouseUrl('/tenant-store-management'));
  await page.getByRole('main').getByText('已归档', { exact: true }).click();
  const row = page.locator('tbody tr').filter({ hasText: '已归档门店' });
  await row.getByText('彻底删除', { exact: true }).click();
  await clickOpenedDialogConfirmation(page.locator('.zdm-admin-confirm-dialog:visible'), '确认彻底删除');
  const progress = page.locator('.t-dialog:visible').filter({ has: page.getByRole('progressbar') });
  await waitForOpenedDialog(progress);
  await progress.locator('.t-dialog__close').click();
  await expect(progress).toHaveCount(0);
  await expect(row.getByText('彻底删除', { exact: true })).toHaveClass(/t-is-disabled/);
  release();
  await expect(row).toHaveCount(0);
  await expect(page.getByText('还有事项需要人工核查')).toBeHidden();
  expect([writes, reads]).toEqual([1, 0]);
});
