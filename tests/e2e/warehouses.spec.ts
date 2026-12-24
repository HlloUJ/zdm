import { expect, test, type Page } from '@playwright/test';
import { installAdminApiMocks } from './admin-api-mocks';

const path = '/supply-chain/warehouse-management';
const grants = ['view', 'create', 'edit', 'toggle-status', 'delete'].map(action => 'supply-chain.warehouse-management.' + action);
const labels = ['查看', '新增', '编辑', '停用/启用', '删除'];
const warehouse = {
  id: 1, code: 'GZ-01', name: '广州中心仓', manager: '李经理',
  regionCode: '440113', region: '广东省广州市番禺区', detailAddress: '南村镇工业路1号', address: '广东省广州市番禺区南村镇工业路1号',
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
    records[0].address = records[0].region + records[0].detailAddress;
    return route.fulfill({ json: { code: 0, data: records[0] } });
  });
  await page.goto(path);
  const main = page.getByRole('main');
  await expect(main.getByText('广州中心仓', { exact: true })).toBeVisible();
  await expect(main.getByText('王明', { exact: true })).toBeVisible();
  await expect(main.getByText('2026/01/02 03:04')).toBeVisible();
  await main.getByRole('button', { name: '新增' }).click();
  const form = page.locator('.t-dialog:visible');
  await form.getByRole('button', { name: '确认新增' }).click();
  await expect(form.getByText('请输入仓库名称', { exact: true })).toBeVisible();
  await expect(form.getByText('请输入仓库编号', { exact: true })).toBeVisible();
  for (const message of ['请选择省市区', '请输入详细地址', '请输入仓库负责人', '请输入联系电话']) {
    await expect(form.getByText(message, { exact: true })).toBeVisible();
  }
  expect(changes).toHaveLength(0);
  await form.getByPlaceholder('请输入仓库名称').fill('佛山中心仓');
  await form.getByPlaceholder('请输入仓库编号').fill('FS-02');
  await form.getByPlaceholder('请选择省市区').click();
  const panel = page.locator('.t-cascader__panel:visible');
  for (const label of ['广东省', '佛山市', '南海区']) {
    await panel.getByText(label, { exact: true }).click();
  }
  await form.getByPlaceholder('请输入详细地址').fill('桂城街道2号');
  await form.getByPlaceholder('请输入仓库负责人').fill('张经理');
  await form.getByPlaceholder('请输入联系电话').fill('0757-12345678');
  const note = '字'.repeat(200);
  await form.getByPlaceholder('请输入备注').fill(note + '多');
  await expect(form.getByPlaceholder('请输入备注')).toHaveValue(note);
  await expect(form.locator('.t-textarea__limit')).toHaveText('200/200');
  await form.getByRole('button', { name: '确认新增' }).click();
  const first = main.locator('tbody tr').first();
  await expect(first).toContainText('佛山中心仓');
  await expect(first).toContainText('广东省佛山市南海区桂城街道2号');
  expect(changes[0]).toEqual({
    name: '佛山中心仓', code: 'FS-02', regionCode: '440605', region: '广东省佛山市南海区',
    detailAddress: '桂城街道2号', manager: '张经理', contactPhone: '0757-12345678', remark: note,
  });
  await main.getByPlaceholder('请输入仓库名称/编号').fill('gz-01');
  await main.getByRole('button', { name: '查询' }).click();
  await expect(first).toContainText('广州中心仓');
  await main.getByRole('button', { name: '重置' }).click();
  await expect(first).toContainText('佛山中心仓');
  await first.getByText('编辑', { exact: true }).click();
  await expect(form.getByPlaceholder('请输入详细地址')).toHaveValue('桂城街道2号');
  await expect(form.getByPlaceholder('请输入备注')).toHaveValue(note);
  await form.getByPlaceholder('请输入联系电话').clear();
  await form.getByRole('button', { name: '确认保存' }).click();
  await expect(form.getByText('请输入联系电话', { exact: true })).toBeVisible();
  expect(changes).toHaveLength(1);
  await form.getByPlaceholder('请输入联系电话').fill('0757-12345678');
  await form.getByPlaceholder('请输入仓库负责人').fill('赵经理');
  await form.getByRole('button', { name: '确认保存' }).click();
  await expect(first).toContainText('赵经理');
  expect(changes[1]).toEqual({ ...changes[0], manager: '赵经理' });
  await first.getByText('停用', { exact: true }).click();
  await expect(form).toContainText('佛山中心仓（FS-02）');
  await form.getByRole('button', { name: '确认停用' }).click();
  await expect(first.locator('.t-tag')).toHaveText('停用');
  expect(changes[2]).toEqual({ status: 'disabled' });
});

test('editing a legacy warehouse preserves the original address and asks for the missing region', async ({ page }) => {
  await login(page, grants);
  const legacy = { ...warehouse, regionCode: null, region: null, address: '南门3号', detailAddress: '南门3号' };
  await page.route('**/api/admin/warehouses', route => route.fulfill({ json: { code: 0, data: [legacy] } }));
  await page.goto(path);
  const main = page.getByRole('main');
  await expect(main.getByText('南门3号', { exact: true })).toBeVisible();
  await main.getByText('编辑', { exact: true }).click();
  const form = page.locator('.t-dialog:visible');
  await expect(form.getByPlaceholder('请输入详细地址')).toHaveValue('南门3号');
  await form.getByRole('button', { name: '确认保存' }).click();
  await expect(form.getByText('请选择省市区', { exact: true })).toBeVisible();
});

test('warehouse columns and address tooltip use the correct order, placement and local creation time', async ({ page }) => {
  await login(page, grants);
  const address = '湖北省十堰市张湾区张湾大道100号工业园北门一楼收货处';
  const record = { ...warehouse, address, createdAt: '2026-12-24T14:03:12.030' };
  await page.route('**/api/admin/warehouses', route => route.fulfill({ json: { code: 0, data: [record] } }));
  await page.goto(path);
  const main = page.getByRole('main');
  await expect(main.locator('thead tr').first().locator('th')).toHaveText([
    '序号', '仓库编号', '仓库名称', '仓库地址', '仓库负责人', '联系电话', '启用状态', '创建人', '创建时间', '操作',
  ]);
  await expect(main.getByText('2026/12/24 14:03', { exact: true })).toBeVisible();
  await expect(main.getByText('南门', { exact: true })).toHaveCount(0);
  const cell = main.locator('tbody td').nth(3);
  await expect(cell).toContainText(address);
  await cell.hover();
  const tip = page.locator('.t-popup__content:visible').filter({ hasText: address });
  await expect(tip).toBeVisible();
  await expect.poll(async () => (await tip.boundingBox())!.y).toBeGreaterThan((await cell.boundingBox())!.y + 20);
});

test('warehouse editor closes on the overlay and reports a name conflict on the name field', async ({ page }) => {
  await login(page, grants);
  let writes = 0;
  await page.route('**/api/admin/warehouses**', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { code: 0, data: [warehouse] } });
    writes++;
    return route.fulfill({
      status: 400, headers: { 'X-Zdm-Invalid-Field': 'name' },
      json: { code: 400, message: '仓库名称已存在', data: null },
    });
  });
  await page.goto(path);
  const main = page.getByRole('main');
  const dialog = page.locator('.t-dialog:visible');
  const overlay = page.locator('.t-dialog__position').filter({ has: dialog });
  await main.getByRole('button', { name: '新增' }).click();
  await dialog.getByPlaceholder('请输入仓库名称').fill('未提交的新仓');
  await overlay.click({ position: { x: 5, y: 5 } });
  await expect(dialog).toHaveCount(0);
  await main.getByText('编辑', { exact: true }).click();
  await expect(dialog.getByPlaceholder('请输入备注')).toHaveValue('南门');
  await dialog.getByPlaceholder('请输入仓库名称').fill('已存在的仓库');
  await dialog.getByRole('button', { name: '确认保存' }).click();
  const field = dialog.locator('.t-form__item').filter({ has: page.getByPlaceholder('请输入仓库名称') });
  await expect(field.getByText('仓库名称已存在')).toBeVisible();
  await dialog.getByPlaceholder('请输入仓库名称').fill('另一个仓库');
  await expect(field.getByText('仓库名称已存在')).toHaveCount(0);
  await overlay.click({ position: { x: 5, y: 5 } });
  await expect(dialog).toHaveCount(0);
  expect(writes).toBe(1);
});

test('deleting one warehouse checks its identity, allows overlay cancellation and refreshes a short last page', async ({ page }) => {
  await login(page, [grants[0], grants[4]]);
  const rows = Array.from({ length: 11 }, (_, i) => ({ ...warehouse, id: i + 1, code: 'GZ-' + (11 - i) }));
  let checks = 0;
  const removed: string[] = [];
  await page.route('**/api/admin/warehouses**', route => {
    const req = route.request();
    if (req.url().endsWith('/11/delete-check')) {
      checks++;
      return route.fulfill({ json: { code: 0, data: rows[10] } });
    }
    if (req.method() === 'DELETE') {
      removed.push(new URL(req.url()).pathname);
      rows.pop();
      return route.fulfill({ json: { code: 0, data: true } });
    }
    return route.fulfill({ json: { code: 0, data: rows } });
  });
  await page.goto(path);
  const main = page.getByRole('main');
  await expect(main.locator('tbody tr')).toHaveCount(10);
  await expect(main.getByText(/^(新增|编辑|停用)$/)).toHaveCount(0);
  await main.locator('.t-pagination__btn-next').click();
  await expect(main.locator('tbody tr')).toHaveCount(1);
  const dialog = page.locator('.t-dialog:visible');
  await main.getByText('删除', { exact: true }).click();
  await expect(dialog).toContainText('广州中心仓（GZ-1）');
  await page.locator('.t-dialog__position').filter({ has: dialog }).click({ position: { x: 5, y: 5 } });
  await expect(dialog).toHaveCount(0);
  expect(removed).toEqual([]);
  await main.getByText('删除', { exact: true }).click();
  await dialog.getByRole('button', { name: '确认删除' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(main.locator('tbody tr')).toHaveCount(10);
  await expect(main.getByText('GZ-1', { exact: true })).toHaveCount(0);
  expect(checks).toBe(2);
  expect(removed).toEqual(['/api/admin/warehouses/11']);
});

test('a changed or rejected warehouse never opens the delete confirmation', async ({ page }) => {
  await login(page, grants);
  let checks = 0;
  await page.route('**/api/admin/warehouses**', route => {
    if (!route.request().url().endsWith('/delete-check')) return route.fulfill({ json: { code: 0, data: [warehouse] } });
    if (++checks === 1) return route.fulfill({ json: { code: 0, data: { ...warehouse, code: 'NEW' } } });
    return route.fulfill({ status: 403, json: { code: 403, message: '无权操作', data: null } });
  });
  await page.goto(path);
  const link = page.getByRole('main').getByText('删除', { exact: true });
  await link.click();
  await expect(page.getByText('仓库资料已变化，请重新操作')).toBeVisible();
  await expect(page.locator('.t-dialog:visible')).toHaveCount(0);
  await link.click();
  await expect(page.getByText('操作条件检查失败，请稍后重试')).toBeVisible();
  await expect(page.locator('.t-dialog:visible')).toHaveCount(0);
});

test('view-only warehouse access has neither row actions nor selection', async ({ page }) => {
  await login(page, [grants[0]]);
  await page.route('**/api/admin/warehouses', route => route.fulfill({ json: { code: 0, data: [warehouse] } }));
  await page.goto(path);
  const main = page.getByRole('main');
  await expect(main.getByText('广州中心仓', { exact: true })).toBeVisible();
  await expect(main.getByText(/^(新增|编辑|停用|删除|操作)$/)).toHaveCount(0);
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
