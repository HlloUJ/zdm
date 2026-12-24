import { expect, test, type Page } from '@playwright/test';
import { installAdminApiMocks } from './admin-api-mocks';

const path = '/supply-chain/warehouse-management';
const grants = ['view', 'create', 'edit', 'toggle-status'].map(action => 'supply-chain.warehouse-management.' + action);
const labels = ['查看', '新增', '编辑', '停用/启用'];
const warehouse = {
  id: 1, code: 'GZ-01', name: '广州中心仓', address: '广州市番禺区', manager: '李经理',
  contactPhone: '020-12345678', remark: '南门', status: 'enabled', createdAt: '2026-01-02T03:04:00', createdByName: '王明',
};

async function login(page: Page, permissions: string[], clientCode = 'supply-chain') {
  await installAdminApiMocks(page);
  await page.addInitScript(({ permissions, clientCode }) => {
    localStorage.setItem('zdm-admin-token', 'dev-token');
    localStorage.setItem('zdm-admin-user', JSON.stringify({
      id: 1, name: '王明', phone: '19900009901', clientCode, dataPermission: 'all',
      roles: [clientCode === 'admin' ? 'SUPER_ADMIN' : 'EMPLOYEE'], permissions,
    }));
  }, { permissions, clientCode });
}

test('warehouse list, search, validation, edit and status use the actual page controls', async ({ page }) => {
  await login(page, grants);
  const records = [warehouse];
  const changes: Record<string, string>[] = [];
  await page.route('**/api/admin/warehouses**', route => {
    const request = route.request();
    if (request.url().endsWith('/status-check')) return route.fulfill({ json: { code: 0, data: records[0] } });
    if (request.method() === 'GET') return route.fulfill({ json: { code: 0, data: records } });
    const fields = request.postDataJSON();
    changes.push(fields);
    if (request.method() === 'POST') records.unshift({ ...warehouse, ...fields, id: 2, createdAt: '2026-02-02T03:04:00' });
    else Object.assign(records[0], fields);
    return route.fulfill({ json: { code: 0, data: records[0] } });
  });
  await page.goto(path);
  const main = page.getByRole('main');
  await expect(main.getByText('广州中心仓', { exact: true })).toBeVisible();
  await expect(main.getByText('王明', { exact: true })).toBeVisible();
  await expect(main.getByText('2026/01/02 11:04')).toBeVisible();
  await main.getByRole('button', { name: '新增' }).click();
  const form = page.locator('.t-dialog:visible');
  await form.getByRole('button', { name: '确认新增' }).click();
  await expect(form.getByText('请输入仓库名称', { exact: true })).toBeVisible();
  await expect(form.getByText('请输入仓库编号', { exact: true })).toBeVisible();
  await expect(form.getByText('请输入仓库地址', { exact: true })).toBeVisible();
  expect(changes).toHaveLength(0);
  await form.getByPlaceholder('请输入仓库名称').fill('佛山中心仓');
  await form.getByPlaceholder('请输入仓库编号').fill('FS-02');
  await form.getByPlaceholder('请输入仓库地址').fill('佛山市南海区');
  await form.getByRole('button', { name: '确认新增' }).click();
  const first = main.locator('tbody tr').first();
  await expect(first).toContainText('佛山中心仓');
  expect(changes[0]).toEqual({ name: '佛山中心仓', code: 'FS-02', address: '佛山市南海区', manager: '', contactPhone: '', remark: '' });
  await main.getByPlaceholder('请输入仓库名称/编号').fill('gz-01');
  await main.getByRole('button', { name: '查询' }).click();
  await expect(first).toContainText('广州中心仓');
  await main.getByRole('button', { name: '重置' }).click();
  await expect(first).toContainText('佛山中心仓');
  await first.getByText('编辑', { exact: true }).click();
  await form.getByPlaceholder('请输入仓库负责人').fill('赵经理');
  await form.getByRole('button', { name: '确认保存' }).click();
  await expect(first).toContainText('赵经理');
  await first.getByText('停用', { exact: true }).click();
  await expect(form).toContainText('佛山中心仓（FS-02）');
  await form.getByRole('button', { name: '确认停用' }).click();
  await expect(first.locator('.t-tag')).toHaveText('停用');
  expect(changes[2]).toEqual({ status: 'disabled' });
});

test('view-only warehouse access has neither row actions nor selection', async ({ page }) => {
  await login(page, [grants[0]]);
  await page.route('**/api/admin/warehouses', route => route.fulfill({ json: { code: 0, data: [warehouse] } }));
  await page.goto(path);
  const main = page.getByRole('main');
  await expect(main.getByText('广州中心仓', { exact: true })).toBeVisible();
  await expect(main.getByText(/^(新增|编辑|停用|操作)$/)).toHaveCount(0);
  await expect(main.getByRole('checkbox')).toHaveCount(0);
});

test('the warehouse route is unavailable to the operations administrator', async ({ page }) => {
  await login(page, ['all'], 'admin');
  await page.goto(path);
  await expect(page).not.toHaveURL(/warehouse-management$/);
  await expect(page.locator('.side-nav').getByText('仓库管理', { exact: true })).toHaveCount(0);
});

test('the supply-chain terminal matrix offers only the registered warehouse actions', async ({ page }) => {
  await login(page, ['all'], 'admin');
  await page.goto('/terminal-function-allocation');
  const main = page.getByRole('main');
  await main.locator('.terminal-tabs').getByText('供应链协同系统', { exact: true }).click();
  await main.locator('.permission-module-list').getByText('仓库管理', { exact: true }).click();
  await expect(main.locator('.permission-matrix .permission-action-grid .t-checkbox')).toHaveText(labels);
});

test('the supply-chain role matrix exposes the allocated warehouse actions', async ({ page }) => {
  await login(page, [
    'admin.permission-management.role-management.supply-chain.view',
    'admin.permission-management.role-management.supply-chain.permission',
  ]);
  const main = page.getByRole('main');
  await page.route('**/api/admin/roles?clientCode=supply-chain', route => route.fulfill({ json: { code: 0, data: [
    { id: 42, code: 'DEPOT', name: '仓库管理员', status: 'enabled', functionPermissions: '', dataScope: 'all' },
  ] } }));
  await page.route('**/api/admin/roles/permission-scope?clientCode=supply-chain', route => route.fulfill({
    json: { code: 0, data: { audience: 'supply-chain', functionPermissions: grants.join(',') } },
  }));
  await page.goto('/role-management');
  await main.locator('tr').filter({ hasText: '仓库管理员' }).getByText('权限', { exact: true }).click();
  const dialog = page.locator('.t-dialog:visible');
  await expect(dialog.getByText('仓库管理', { exact: true }).first()).toBeVisible();
  await expect(dialog.locator('.permission-action-grid .t-checkbox')).toHaveText(labels);
});
