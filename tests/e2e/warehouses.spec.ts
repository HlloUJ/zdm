import { expect, test, type Page } from '@playwright/test';
import { warehouseTabs } from '../../src/services/functionCatalogSupplyData';
import { installAdminApiMocks } from './admin-api-mocks';

const path = '/supply-chain/warehouse-management';
const grants = ['view', 'create', 'edit', 'toggle-status', 'delete'].map(action => 'supply-chain.warehouse-management.' + action);
const supplierGrants = grants.map(action => action.replace('warehouse-management.', 'warehouse-management.supplier.'));
const partnerGrants = grants.map(action => action.replace('warehouse-management.', 'warehouse-management.partner-store.'));
const internalGrants = grants.map(action => action.replace('warehouse-management.', 'warehouse-management.internal-supplier.'));
const labels = ['查看', '新增', '编辑', '停用/启用', '删除'];
const tabLabels = ['平台仓库', '合伙人门店仓库', '内部供应商仓库', '外部供应商仓库'];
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

const ownerLabels: Record<string, string[]> = {
  platform: [],
  supplier: ['所属供应商：'],
  'partner-store': ['所属租户：', '所属门店：'],
  'internal-supplier': ['所属租户：', '所属门店：'],
};

for (const tab of warehouseTabs) {
  test(`warehouse filters for ${tab.label} combine code, keyword and status`, async ({ page }) => {
    await login(page, [tab.prefix + '.view']);
    const data = [
      warehouse,
      { ...warehouse, id: 2, code: 'FS-02', name: '广州 GZ-中转仓' },
      { ...warehouse, id: 3, code: 'GZ-03', name: '增城分仓', status: 'disabled' },
    ];
    await page.route('**/api/admin/*warehouses', route => route.fulfill({ json: { code: 0, data } }));
    await page.goto(path);
    const main = page.getByRole('main');
    const filters = main.locator('.filter-fields');
    const code = filters.getByPlaceholder('请输入仓库编号');
    const keyword = filters.getByPlaceholder('请输入仓库名称/编号');
    const search = main.getByRole('button', { name: '查询' });
    const rows = main.locator('tbody');
    await expect(filters.locator('.t-form__label')).toHaveText([...ownerLabels[tab.value], '仓库编号：', '仓库：', '状态：']);
    await expect(rows).toContainText('FS-02');

    await code.fill(' gZ- ');
    await expect(rows).toContainText('FS-02');
    await search.click();
    await expect(rows).not.toContainText('FS-02');
    await expect(rows).toContainText('GZ-03');
    await keyword.fill('广州');
    await search.click();
    await expect(rows).toContainText('GZ-01');
    await expect(rows).not.toContainText('GZ-03');
    await expect(rows).not.toContainText('FS-02');

    await filters.getByPlaceholder('请选择状态').click();
    await page.locator('.t-select-option:visible').getByText('停用', { exact: true }).click();
    await search.click();
    await expect(rows).not.toContainText('GZ-01');
    await keyword.clear();
    await search.click();
    await expect(rows).toContainText('GZ-03');
    await expect(rows).not.toContainText('GZ-01');
    await main.getByRole('button', { name: '重置' }).click();
    await expect(code).toHaveValue('');
    await expect(rows).toContainText('FS-02');
    await expect(rows).toContainText('GZ-01');
  });
}

test('warehouse list, search, validation, edit and status use the actual page controls', async ({ page }) => {
  await login(page, grants);
  const records = [warehouse];
  const changes: Record<string, string>[] = [];
  await page.route('**/api/admin/warehouses**', route => {
    const request = route.request();
    if (request.url().endsWith('/status-check')) return route.fulfill({ json: { code: 0, data: records[0] } });
    if (request.url().includes('/profile-check')) {
      const { detailAddress, contactPhone } = request.postDataJSON();
      const fieldErrors = [];
      if (!detailAddress) fieldErrors.push({ field: 'detailAddress', message: '请输入详细地址' });
      if (!contactPhone) fieldErrors.push({ field: 'contactPhone', message: '请输入联系电话' });
      return route.fulfill({ status: 400, json: { code: 400, fieldErrors } });
    }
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
  await form.getByPlaceholder('请输入详细地址').fill(' 桂城 街道\u30002  号 ');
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
  await form.getByPlaceholder('请输入详细地址').fill(' \u3000\u00a0 ');
  await form.getByRole('button', { name: '确认保存' }).click();
  await expect(form.getByText('请输入详细地址', { exact: true })).toBeVisible();
  expect(changes).toHaveLength(1);
  await form.getByPlaceholder('请输入详细地址').fill(' 桂 城街道 3 号 ');
  await form.getByRole('button', { name: '确认保存' }).click();
  await expect(first).toContainText('赵经理');
  await expect(first).toContainText('广东省佛山市南海区桂城街道3号');
  expect(changes[1]).toEqual({ ...changes[0], manager: '赵经理', detailAddress: '桂城街道3号' });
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
  await page.route('**/api/admin/warehouses/profile-check?id=1', route => route.fulfill({
    status: 400, json: { code: 400, fieldErrors: [{ field: 'regionCode', message: '请选择省市区' }] },
  }));
  await page.goto(path);
  const main = page.getByRole('main');
  await expect(main.getByText('南门3号', { exact: true })).toBeVisible();
  await main.getByText('编辑', { exact: true }).click();
  const form = page.locator('.t-dialog:visible');
  await expect(form.getByPlaceholder('请输入详细地址')).toHaveValue('南门3号');
  await form.getByRole('button', { name: '确认保存' }).click();
  await expect(form.getByText('请选择省市区', { exact: true })).toBeVisible();
});

for (const editing of [false, true]) {
  test((editing ? '编辑' : '新增') + '仓库一次列出名称、编号冲突和所有必填提示，修改仅清除对应字段', async ({ page }) => {
    await login(page, grants);
    if (editing) await page.setViewportSize({ width: 1120, height: 460 });
    const requests: string[] = [];
    const conflicts = [
      { field: 'code', message: '仓库编号已存在' },
      { field: 'name', message: '仓库名称已存在' },
    ];
    await page.route('**/api/admin/warehouses**', route => {
      const req = route.request();
      if (req.method() === 'GET') return route.fulfill({ json: { code: 0, data: [warehouse] } });
      const url = new URL(req.url());
      requests.push(req.method() + ' ' + url.pathname + url.search);
      const fieldErrors = [...conflicts];
      if (!req.postDataJSON().contactPhone) fieldErrors.push({ field: 'contactPhone', message: '请输入联系电话' });
      return route.fulfill({
        status: 400, headers: { 'X-Zdm-Invalid-Field': 'code' },
        json: { code: 400, message: '仓库编号已存在', data: null, fieldErrors },
      });
    });
    await page.goto(path);
    const main = page.getByRole('main');
    if (editing) await main.getByText('编辑', { exact: true }).click();
    else await main.getByRole('button', { name: '新增' }).click();
    const form = page.locator('.t-dialog:visible');
    const name = form.getByPlaceholder('请输入仓库名称');
    const code = form.getByPlaceholder('请输入仓库编号');
    const phone = form.getByPlaceholder('请输入联系电话');
    const submit = form.getByRole('button', { name: editing ? '确认保存' : '确认新增' });
    const summary = page.locator('.zdm-admin-feedback');
    await name.fill('已存在仓库');
    await code.fill('CONFLICT');
    if (editing) await phone.clear();
    await phone.focus();
    await phone.blur();
    expect(requests).toEqual([]);
    await expect(summary).toHaveCount(0);
    await submit.click();
    const check = 'POST /api/admin/warehouses/profile-check' + (editing ? '?id=1' : '');
    const errors = form.locator('.t-form__item').filter({ has: page.locator('.t-is-error') });
    const messages = ['仓库名称已存在', '仓库编号已存在'];
    if (!editing) messages.push('请选择省市区', '请输入详细地址', '请输入仓库负责人');
    messages.push('请输入联系电话');
    await expect(errors).toContainText(messages);
    await expect(errors).toHaveCount(messages.length);
    await expect(summary).toHaveText(['表单校验未通过，请检查标红字段']);
    await expect(name).toBeInViewport();
    expect(requests).toEqual([check]);
    await name.fill('新名称');
    await expect(form.getByText('仓库名称已存在')).toHaveCount(0);
    await expect(errors).toContainText(messages.slice(1));
    await expect(code).toHaveValue('CONFLICT');
    await name.fill('已存在仓库');
    await expect(form.getByText('仓库名称已存在')).toHaveCount(0);
    if (!editing) {
      await form.getByPlaceholder('请选择省市区').click();
      for (const label of ['广东省', '佛山市', '南海区']) {
        await page.locator('.t-cascader__panel:visible').getByText(label, { exact: true }).click();
      }
      await form.getByPlaceholder('请输入详细地址').fill('桂城街道2号');
      await form.getByPlaceholder('请输入仓库负责人').fill('张经理');
    }
    await phone.fill('0757-12345678');
    await expect(errors).toHaveCount(1);
    expect(requests).toEqual([check]);
    await submit.click();
    await expect(errors).toHaveCount(2);
    await expect(errors).toContainText(['仓库名称已存在', '仓库编号已存在']);
    await expect(summary).toHaveText(['表单校验未通过，请检查标红字段']);
    expect(requests).toEqual([check, editing ? 'PUT /api/admin/warehouses/1' : 'POST /api/admin/warehouses']);
    await form.getByRole('button', { name: '取消' }).click();
    await expect(form).toHaveCount(0);
    await main.getByRole('button', { name: '新增' }).click();
    await expect(errors).toHaveCount(0);
  });
}

test('a delayed warehouse check cannot flag a corrected value or write an incomplete form', async ({ page }) => {
  await login(page, grants);
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let checks = 0;
  let writes = 0;
  await page.route('**/api/admin/warehouses**', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { code: 0, data: [warehouse] } });
    if (!route.request().url().endsWith('/profile-check?id=1')) {
      writes++;
      return route.fulfill({ json: { code: 0, data: warehouse } });
    }
    if (++checks === 1) {
      await pending;
      return route.fulfill({ status: 400, json: { code: 400, fieldErrors: [
        { field: 'name', message: '仓库名称已存在' },
        { field: 'code', message: '仓库编号已存在' },
        { field: 'manager', message: '请输入仓库负责人' },
      ] } });
    }
    return route.fulfill({ status: 503, json: { code: 503, message: '校验服务暂时不可用' } });
  });
  await page.goto(path);
  await page.getByRole('main').getByText('编辑', { exact: true }).click();
  const form = page.locator('.t-dialog:visible');
  const submit = form.getByRole('button', { name: '确认保存' });
  const name = form.getByPlaceholder('请输入仓库名称');
  await name.fill('重复名称');
  await form.getByPlaceholder('请输入仓库编号').fill('重复编号');
  await form.getByPlaceholder('请输入仓库负责人').clear();
  await submit.click();
  await expect.poll(() => checks).toBe(1);
  await name.fill('新的名称');
  release();
  await expect(form.getByText('仓库编号已存在')).toBeVisible();
  await expect(form.getByText('请输入仓库负责人')).toBeVisible();
  await expect(form.getByText('仓库名称已存在')).toHaveCount(0);
  await expect(page.locator('.zdm-admin-feedback')).toHaveText(['表单校验未通过，请检查标红字段']);
  await submit.click();
  await expect(page.getByText('校验服务暂时不可用')).toBeVisible();
  await expect(name).toHaveValue('新的名称');
  await expect(form.getByText('请输入仓库负责人')).toBeVisible();
  await expect(form.getByText('仓库编号已存在')).toHaveCount(0);
  expect(checks).toBe(2);
  expect(writes).toBe(0);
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
  await expect(page.locator('.side-nav').getByText('库存地址管理', { exact: true })).toHaveCount(0);
});

test('the supply-chain terminal matrix offers only the registered warehouse actions', async ({ page }) => {
  await login(page, ['all'], 'admin');
  await page.goto('/terminal-function-allocation');
  const main = page.getByRole('main');
  await main.locator('.terminal-tabs').getByText('供应链协同系统', { exact: true }).click();
  await main.locator('.permission-module-list').getByText('库存地址管理', { exact: true }).click();
  const matrix = main.locator('.permission-matrix');
  await expect(matrix.locator('.permission-tab-text')).toHaveText(tabLabels);
  for (const label of tabLabels) await expect(matrix.getByText(label, { exact: true })).toBeVisible();
  await expect(matrix.locator('.permission-action-grid .t-checkbox')).toHaveText([...labels, ...labels, ...labels, ...labels]);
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
    json: { code: 0, data: { audience: 'supply-chain', functionPermissions: [...grants, ...partnerGrants, ...supplierGrants, ...internalGrants].join(',') } },
  }));
  await page.goto('/role-management');
  await main.locator('tr').filter({ hasText: '仓库管理员' }).getByText('权限', { exact: true }).click();
  const dialog = page.locator('.t-dialog:visible');
  await expect(dialog.getByText('库存地址管理', { exact: true }).first()).toBeVisible();
  await expect(dialog.locator('.permission-tab-text')).toHaveText(tabLabels);
  for (const label of tabLabels) await expect(dialog.getByText(label, { exact: true })).toBeVisible();
  await expect(dialog.locator('.permission-action-grid .t-checkbox')).toHaveText([...labels, ...labels, ...labels, ...labels]);
});

test('both warehouse tabs keep separate records, permissions, filters, and required fields', async ({ page }) => {
  await login(page, [...grants, ...supplierGrants]);
  const saved: Record<string, unknown>[] = [];
  const api = '/api/admin/supplier-warehouses';
  const writes: string[] = [];
  await page.route('**/api/admin/warehouses', route => route.fulfill({ json: { code: 0, data: [warehouse] } }));
  await page.route('**/api/admin/supplier-warehouses**', route => {
    const req = route.request();
    const key = new URL(req.url()).pathname.slice(api.length);
    const ok = (data: unknown) => route.fulfill({ json: { code: 0, data } });
    if (key === '/supplier-options') return ok([{ id: 42, name: '番禺石材' }]);
    if (req.method() === 'GET') return ok(key ? saved[0] : saved);
    writes.push(req.method() + ' ' + (key || '/'));
    if (req.method() === 'DELETE') {
      saved.pop();
      return ok(true);
    }
    const body = req.postDataJSON();
    if (!key) saved.push({ id: 1, status: 'enabled', supplierName: '番禺石材', createdAt: warehouse.createdAt });
    if (req.method() === 'PUT') expect(body.supplierId).toBe(42);
    Object.assign(saved[0], body);
    saved[0].address = String(saved[0].region) + saved[0].detailAddress;
    return ok(saved[0]);
  });
  await page.goto(path);
  const main = page.getByRole('main');
  const tabs = main.locator('.t-tabs__nav-item');
  await expect(tabs).toHaveText(['平台仓库', '外部供应商仓库']);
  await expect(main.locator('tbody')).toContainText('广州中心仓');
  await main.getByPlaceholder('请输入仓库编号').fill('GZ');
  await main.getByPlaceholder('请输入仓库名称/编号').fill('广州');
  await main.getByRole('button', { name: '查询' }).click();
  await tabs.last().click();
  await expect(main.getByPlaceholder('请输入仓库编号')).toHaveValue('');
  await expect(main.getByPlaceholder('请输入仓库名称/编号')).toHaveValue('');
  await expect(main.locator('tbody')).not.toContainText('广州中心仓');
  await main.getByRole('button', { name: '新增' }).click();
  const dialog = page.locator('.t-dialog:visible');
  await dialog.getByRole('button', { name: '确认新增' }).click();
  for (const message of ['请选择所属供应商', '请选择省市区', '请输入详细地址']) {
    await expect(dialog.getByText(message, { exact: true })).toBeVisible();
  }
  await expect(dialog.locator('.t-form__item').filter({ has: page.locator('.t-is-error') })).toHaveCount(3);
  expect(writes).toEqual([]);
  await dialog.getByPlaceholder('请选择所属供应商').click();
  await page.locator('.t-select-option:visible').filter({ hasText: '番禺石材' }).click();
  await dialog.getByPlaceholder('请选择省市区').click();
  for (const label of ['广东省', '广州市', '番禺区']) {
    await page.locator('.t-cascader__panel:visible').getByText(label, { exact: true }).click();
  }
  await dialog.getByPlaceholder('请输入详细地址').fill(' \u3000\u00a0 ');
  await dialog.getByRole('button', { name: '确认新增' }).click();
  await expect(dialog.getByText('请输入详细地址', { exact: true })).toBeVisible();
  expect(writes).toEqual([]);
  await dialog.getByPlaceholder('请输入详细地址').fill(' 园\u3000区  3号 ');
  await dialog.getByRole('button', { name: '确认新增' }).click();
  const row = main.locator('tbody tr').first();
  await expect(row).toContainText('番禺石材');
  await expect(row).toContainText('广东省广州市番禺区园区3号');
  expect(saved[0]).toMatchObject({ supplierId: 42, name: '', code: '', manager: '', contactPhone: '' });
  await main.getByPlaceholder('请输入所属供应商').fill('无结果');
  await main.getByRole('button', { name: '查询' }).click();
  await expect(main.locator('tbody')).not.toContainText('番禺石材');
  await main.getByRole('button', { name: '重置' }).click();
  await row.getByText('编辑', { exact: true }).click();
  await expect(dialog.getByPlaceholder('请选择所属供应商')).toHaveValue('番禺石材');
  await expect(dialog.getByPlaceholder('请选择所属供应商')).toBeDisabled();
  await expect(dialog.getByPlaceholder('请输入详细地址')).toHaveValue('园区3号');
  await dialog.getByPlaceholder('请输入详细地址').fill(' 园 区4\u00a0号 ');
  await dialog.getByRole('button', { name: '确认保存' }).click();
  await expect(row).toContainText('园区4号');
  expect(saved[0].detailAddress).toBe('园区4号');
  await row.getByText('停用', { exact: true }).click();
  await expect(dialog.locator('.t-dialog__body')).toHaveText('是否停用仓库“广东省广州市番禺区园区4号”？');
  await dialog.getByRole('button', { name: '确认停用' }).click();
  await expect(row.locator('.t-tag')).toHaveText('停用');
  await row.getByText('启用', { exact: true }).click();
  await expect(dialog.locator('.t-dialog__body')).toHaveText('是否启用仓库“广东省广州市番禺区园区4号”？');
  await dialog.getByRole('button', { name: '确认启用' }).click();
  await expect(row.locator('.t-tag')).toHaveText('启用');
  await row.getByText('删除', { exact: true }).click();
  await expect(dialog.locator('.t-dialog__body')).toHaveText('是否删除仓库“广东省广州市番禺区园区4号”？');
  await dialog.getByRole('button', { name: '确认删除' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(main.locator('tbody')).not.toContainText('番禺石材');
  expect(writes).toEqual(['POST /', 'PUT /1', 'PATCH /1/status', 'PATCH /1/status', 'DELETE /1']);
  await tabs.first().click();
  await expect(main.locator('tbody')).toContainText('广州中心仓');
  await expect(main.getByPlaceholder('请输入所属供应商')).toHaveCount(0);
});

test('partner warehouses link tenant and store and remove all address whitespace on create and edit', async ({ page }) => {
  await login(page, [...grants, ...partnerGrants, ...supplierGrants, ...internalGrants]);
  const tenants = [
    { id: 11, name: '甲租户', stores: [{ id: 81, name: '甲门店' }] },
    { id: 12, name: '乙租户', stores: [{ id: 82, name: '乙门店' }] },
  ];
  const writes: Record<string, unknown>[] = [];
  const saved: Record<string, unknown>[] = [];
  const api = '/api/admin/partner-store-warehouses';
  let optionLoads = 0;
  await page.route('**/api/admin/warehouses', route => route.fulfill({ json: { code: 0, data: [warehouse] } }));
  await page.route('**/api/admin/partner-store-warehouses**', route => {
    const req = route.request();
    const key = new URL(req.url()).pathname.slice(api.length);
    const ok = (data: unknown) => route.fulfill({ json: { code: 0, data } });
    if (key === '/tenant-options') {
      optionLoads++;
      return ok(tenants);
    }
    if (req.method() === 'GET') return ok(key ? saved[0] : saved);
    if (req.method() === 'DELETE') {
      saved.pop();
      return ok(true);
    }
    const body = req.postDataJSON();
    writes.push(body);
    if (!key) saved.push({ id: 1, status: 'enabled', createdAt: warehouse.createdAt });
    if (body.tenantId) {
      const tenant = tenants.find(item => item.id === body.tenantId)!;
      const store = tenant.stores.find(item => item.id === body.storeId)!;
      Object.assign(saved[0], { tenantName: tenant.name, storeName: store.name, address: body.region + body.detailAddress });
    }
    Object.assign(saved[0], body);
    return ok(saved[0]);
  });
  await page.goto(path);
  const main = page.getByRole('main');
  const tabs = main.locator('.t-tabs__nav-item');
  await expect(tabs).toHaveText(tabLabels);
  await tabs.nth(1).click();
  await expect(main.getByPlaceholder('请输入所属供应商')).toHaveCount(0);
  await main.getByRole('button', { name: '新增' }).click();
  const form = page.locator('.t-dialog:visible');
  const tenant = form.getByPlaceholder('请选择所属租户');
  const store = form.getByPlaceholder('请选择所属门店');
  const address = form.getByPlaceholder('请输入详细地址');
  const option = (name: string) => page.locator('.t-select-option:visible').filter({ hasText: name });
  await expect(store).toBeDisabled();
  await form.getByRole('button', { name: '确认新增' }).click();
  for (const message of ['请选择所属租户', '请选择所属门店', '请选择省市区', '请输入详细地址']) {
    await expect(form.getByText(message, { exact: true })).toBeVisible();
  }
  await tenant.click();
  await option('甲租户').click();
  await store.click();
  await expect(option('乙门店')).toHaveCount(0);
  await option('甲门店').click();
  await tenant.click();
  await option('乙租户').click();
  await expect(store).toHaveValue('');
  await form.getByRole('button', { name: '确认新增' }).click();
  await expect(form.getByText('请选择所属门店', { exact: true })).toBeVisible();
  await store.click();
  await expect(option('甲门店')).toHaveCount(0);
  await option('乙门店').click();
  await form.getByPlaceholder('请选择省市区').click();
  for (const label of ['广东省', '广州市', '番禺区']) {
    await page.locator('.t-cascader__panel:visible').getByText(label, { exact: true }).click();
  }
  await address.fill(' 　  ');
  await form.getByRole('button', { name: '确认新增' }).click();
  await expect(form.getByText('请输入详细地址', { exact: true })).toBeVisible();
  expect(writes).toHaveLength(0);
  await address.fill('  园 区　3 号  ');
  await form.getByRole('button', { name: '确认新增' }).click();
  const row = main.locator('tbody tr').first();
  await expect(row).toContainText('乙租户');
  await expect(row).toContainText('乙门店');
  await expect(row).toContainText('园区3号');
  expect(writes[0]).toEqual({
    tenantId: 12, storeId: 82, name: '', code: '', manager: '', contactPhone: '', remark: '',
    regionCode: '440113', region: '广东省广州市番禺区', detailAddress: '园区3号',
  });
  for (const field of ['所属租户', '所属门店']) {
    await main.getByPlaceholder('请输入' + field).fill('甲');
    await main.getByRole('button', { name: '查询' }).click();
    await expect(main.locator('tbody')).not.toContainText('乙门店');
    await main.getByRole('button', { name: '重置' }).click();
  }
  await row.getByText('编辑', { exact: true }).click();
  await expect(tenant).toHaveValue('乙租户');
  await expect(store).toHaveValue('乙门店');
  await expect(tenant).toBeDisabled();
  await expect(store).toBeDisabled();
  expect(optionLoads).toBe(1);
  await address.fill('  园　区 4号 ');
  await form.getByRole('button', { name: '确认保存' }).click();
  await expect(row).toContainText('园区4号');
  expect(writes[1]).toEqual({ ...writes[0], detailAddress: '园区4号' });
  await row.getByText('停用', { exact: true }).click();
  await expect(form.locator('.t-dialog__body')).toHaveText('是否停用仓库“广东省广州市番禺区园区4号”？');
  await form.getByRole('button', { name: '确认停用' }).click();
  await expect(row.locator('.t-tag')).toHaveText('停用');
  await row.getByText('删除', { exact: true }).click();
  await expect(form.locator('.t-dialog__body')).toHaveText('是否删除仓库“广东省广州市番禺区园区4号”？');
  await form.getByRole('button', { name: '确认删除' }).click();
  await expect(form).toHaveCount(0);
  await expect(main.locator('tbody')).not.toContainText('乙门店');
});

test('partner warehouse confirmations display only the name, code or full address in that order', async ({ page }) => {
  await login(page, partnerGrants);
  const owner = { tenantId: 11, tenantName: '甲租户', storeId: 81, storeName: '甲门店' };
  const records = [
    { ...warehouse, ...owner, id: 1, name: '南仓', code: 'A1' },
    { ...warehouse, ...owner, id: 2, name: '', code: '11' },
    { ...warehouse, ...owner, id: 3, name: '', code: '' },
  ];
  await page.route('**/api/admin/partner-store-warehouses**', route => {
    const request = route.request();
    const id = new URL(request.url()).pathname.split('/')[4];
    const record = records.find(item => item.id === Number(id));
    if (record && request.method() === 'PATCH') record.status = request.postDataJSON().status;
    return route.fulfill({ json: { code: 0, data: record ?? records } });
  });
  await page.goto(path);
  const rows = page.getByRole('main').locator('tbody tr');
  await expect(rows).toHaveCount(3);
  const dialog = page.locator('.t-dialog:visible');
  for (const [index, identifier] of ['南仓', '11', warehouse.address].entries()) {
    const row = rows.nth(index);
    for (const action of ['停用', '启用', '删除']) {
      await row.getByRole('cell').last().getByText(action, { exact: true }).click();
      await expect(dialog.locator('.t-dialog__header')).toHaveText('是否' + action + '仓库？');
      await expect(dialog.locator('.t-dialog__body')).toHaveText('是否' + action + '仓库“' + identifier + '”？');
      const confirm = dialog.getByRole('button', { name: '确认' + action, exact: true });
      await expect(confirm).toBeVisible();
      if (action === '删除') {
        await dialog.getByRole('button', { name: '取消' }).click();
      } else {
        await confirm.click();
        await expect(row.locator('.t-tag')).toHaveText(action);
      }
      await expect(dialog).toHaveCount(0);
    }
  }
});

test('partner-only access defaults to its own list without loading privileged directories', async ({ page }) => {
  await login(page, [partnerGrants[0]]);
  const unexpected: string[] = [];
  await page.route('**/api/admin/*warehouses**', route => {
    const url = new URL(route.request().url()).pathname;
    if (url !== '/api/admin/partner-store-warehouses') unexpected.push(url);
    return route.fulfill({ json: { code: 0, data: [{ ...warehouse, tenantName: '甲租户', storeName: '甲门店', tenantId: 11, storeId: 81 }] } });
  });
  await page.goto(path);
  const main = page.getByRole('main');
  await expect(main.locator('tbody')).toContainText('甲门店');
  await expect(main.locator('.t-tabs__nav-item')).toHaveCount(0);
  await expect(main.getByRole('button', { name: '新增' })).toHaveCount(0);
  await expect(main.getByText('操作', { exact: true })).toHaveCount(0);
  expect(unexpected).toEqual([]);
});

test('internal supplier warehouses scope the store to the selected tenant and lock both on edit', async ({ page }) => {
  await login(page, [...supplierGrants, ...internalGrants]);
  const api = '/api/admin/internal-supplier-warehouses';
  const submissions: Record<string, unknown>[] = [];
  const records: Record<string, unknown>[] = [];
  const tenants = [
    { id: 21, name: '甲租户', stores: [{ id: 71, name: '甲大板店' }, { id: 72, name: '甲成品店' }] },
    { id: 22, name: '乙租户', stores: [{ id: 73, name: '乙工厂' }] },
  ];
  let loads = 0;
  await page.route('**/api/admin/supplier-warehouses', route => route.fulfill({ json: { code: 0, data: [] } }));
  await page.route('**/api/admin/internal-supplier-warehouses**', route => {
    const request = route.request();
    const suffix = new URL(request.url()).pathname.slice(api.length);
    const reply = (data: unknown) => route.fulfill({ json: { code: 0, data } });
    if (suffix === '/tenant-options') {
      loads++;
      return reply(tenants);
    }
    if (request.method() === 'GET') return reply(suffix ? records[0] : records);
    if (request.method() === 'DELETE') return reply(Boolean(records.pop()));
    const profile = request.postDataJSON();
    if (request.method() === 'PATCH') {
      records[0].status = profile.status;
    } else {
      submissions.push(profile);
      const tenant = tenants.find(t => t.id === profile.tenantId)!;
      records[0] = {
        id: 85, status: 'enabled', createdAt: warehouse.createdAt, ...profile,
        tenantName: tenant.name, storeName: tenant.stores.find(s => s.id === profile.storeId)!.name,
        address: profile.region + profile.detailAddress,
      };
    }
    return reply(records[0]);
  });
  await page.goto(path);
  const main = page.getByRole('main');
  const tabs = main.locator('.t-tabs__nav-item');
  await expect(tabs).toHaveText(['内部供应商仓库', '外部供应商仓库']);
  await expect(main.getByPlaceholder('请输入所属供应商')).toBeVisible();
  await tabs.first().click();
  await expect(main.getByPlaceholder('请输入所属供应商')).toHaveCount(0);
  await main.getByRole('button', { name: '新增' }).click();
  const form = page.locator('.t-dialog:visible');
  const tenant = form.getByPlaceholder('请选择所属租户');
  const store = form.getByPlaceholder('请选择所属门店');
  const address = form.getByPlaceholder('请输入详细地址');
  const option = (name: string) => page.locator('.t-select-option:visible').filter({ hasText: name });
  await expect(form.getByPlaceholder('请选择所属供应商')).toHaveCount(0);
  await expect(store).toBeDisabled();
  await form.getByRole('button', { name: '确认新增' }).click();
  for (const msg of ['请选择所属租户', '请选择所属门店', '请选择省市区', '请输入详细地址']) {
    await expect(form.getByText(msg, { exact: true })).toBeVisible();
  }
  await tenant.click();
  await option('甲租户').click();
  await store.click();
  await expect(option('甲成品店')).toBeVisible();
  await expect(option('乙工厂')).toHaveCount(0);
  await option('甲大板店').click();
  await tenant.click();
  await option('乙租户').click();
  await expect(store).toHaveValue('');
  await store.click();
  await expect(option('甲大板店')).toHaveCount(0);
  await option('乙工厂').click();
  await form.getByPlaceholder('请选择省市区').click();
  for (const label of ['广东省', '广州市', '番禺区']) {
    await page.locator('.t-cascader__panel:visible').getByText(label, { exact: true }).click();
  }
  await address.fill(' \u3000\u00a0 ');
  await form.getByRole('button', { name: '确认新增' }).click();
  await expect(form.getByText('请输入详细地址', { exact: true })).toBeVisible();
  expect(submissions).toHaveLength(0);
  await address.fill('  北 区\u3000A 1号 ');
  await form.getByRole('button', { name: '确认新增' }).click();
  const row = main.locator('tbody tr').first();
  await expect(row).toContainText('乙租户');
  await expect(row).toContainText('乙工厂');
  await expect(row).toContainText('北区A1号');
  expect(submissions[0]).toEqual({
    tenantId: 22, storeId: 73, name: '', code: '', regionCode: '440113', region: '广东省广州市番禺区',
    detailAddress: '北区A1号', manager: '', contactPhone: '', remark: '',
  });
  for (const key of ['所属租户', '所属门店']) {
    await main.getByPlaceholder('请输入' + key).fill('甲');
    await main.getByRole('button', { name: '查询' }).click();
    await expect(main.locator('tbody')).not.toContainText('乙工厂');
    await main.getByRole('button', { name: '重置' }).click();
    await expect(row).toContainText('乙工厂');
  }
  await row.getByText('编辑', { exact: true }).click();
  await expect(tenant).toHaveValue('乙租户');
  await expect(store).toHaveValue('乙工厂');
  await expect(tenant).toBeDisabled();
  await expect(store).toBeDisabled();
  expect(loads).toBe(1);
  await address.fill(' 东\u00a0区 B　2 号 ');
  await form.getByRole('button', { name: '确认保存' }).click();
  await expect(row).toContainText('东区B2号');
  expect(submissions[1]).toEqual({ ...submissions[0], detailAddress: '东区B2号' });
  await row.getByText('停用', { exact: true }).click();
  await expect(form.locator('.t-dialog__body')).toHaveText('是否停用仓库“广东省广州市番禺区东区B2号”？');
  await form.getByRole('button', { name: '确认停用' }).click();
  await expect(row.locator('.t-tag')).toHaveText('停用');
  await row.getByText('删除', { exact: true }).click();
  await expect(form.locator('.t-dialog__body')).toHaveText('是否删除仓库“广东省广州市番禺区东区B2号”？');
  await form.getByRole('button', { name: '确认删除' }).click();
  await expect(main.locator('tbody')).not.toContainText('乙工厂');
});

test('warehouse tab order and internal confirmations use the name, code or address alone', async ({ page }) => {
  await login(page, [...grants, ...internalGrants, ...supplierGrants]);
  const owner = { tenantId: 21, tenantName: '甲租户', storeId: 71, storeName: '甲大板店' };
  const records = [
    { ...warehouse, ...owner, id: 1, name: '南仓', code: 'A1' },
    { ...warehouse, ...owner, id: 2, name: '', code: 'B2' },
    { ...warehouse, ...owner, id: 3, name: '', code: '' },
  ];
  await page.route('**/api/admin/warehouses', route => route.fulfill({ json: { code: 0, data: [warehouse] } }));
  await page.route('**/api/admin/internal-supplier-warehouses**', route => {
    const id = new URL(route.request().url()).pathname.split('/')[4];
    const record = records.find(row => row.id === Number(id));
    if (record && route.request().method() === 'PATCH') record.status = route.request().postDataJSON().status;
    return route.fulfill({ json: { code: 0, data: record ?? records } });
  });
  await page.goto(path);
  const main = page.getByRole('main');
  const tabs = main.locator('.t-tabs__nav-item');
  await expect(tabs).toHaveText(['平台仓库', '内部供应商仓库', '外部供应商仓库']);
  await expect(main.locator('tbody')).toContainText('广州中心仓');
  await tabs.getByText('内部供应商仓库', { exact: true }).click();
  await expect(main.locator('tbody tr')).toHaveCount(3);
  const dialog = page.locator('.t-dialog:visible');
  for (const [index, identifier] of ['南仓', 'B2', warehouse.address].entries()) {
    const row = main.locator('tbody tr').nth(index);
    for (const action of ['停用', '启用', '删除']) {
      await row.getByRole('cell').last().getByText(action, { exact: true }).click();
      await expect(dialog.locator('.t-dialog__header')).toHaveText('是否' + action + '仓库？');
      await expect(dialog.locator('.t-dialog__body')).toHaveText('是否' + action + '仓库“' + identifier + '”？');
      const confirm = dialog.getByRole('button', { name: '确认' + action, exact: true });
      await expect(confirm).toBeVisible();
      if (action === '删除') {
        await dialog.getByRole('button', { name: '取消' }).click();
      } else {
        await confirm.click();
        await expect(row.locator('.t-tag')).toHaveText(action);
      }
      await expect(dialog).toHaveCount(0);
    }
  }
});

test('internal supplier view alone never fetches external or platform owners', async ({ page }) => {
  await login(page, [internalGrants[0]]);
  const requests: string[] = [];
  await page.route('**/api/admin/*warehouses**', route => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: { code: 0, data: [{ ...warehouse, tenantName: '丁租户', storeName: '丁工厂' }] } });
  });
  await page.goto(path);
  const main = page.getByRole('main');
  await expect(main.locator('tbody')).toContainText('丁工厂');
  await expect(main.locator('.t-tabs__nav-item')).toHaveCount(0);
  await expect(main.getByText(/^(新增|编辑|停用|删除|操作)$/)).toHaveCount(0);
  expect(requests).toEqual(['/api/admin/internal-supplier-warehouses']);
});

test('supplier-only view hides tabs and cannot fetch platform rows or edit supplier warehouses', async ({ page }) => {
  await login(page, [supplierGrants[0]]);
  const requests: string[] = [];
  await page.route('**/api/admin/*warehouses**', route => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: { code: 0, data: [{ ...warehouse, name: '', code: '', supplierId: 7, supplierName: '北区石材' }] } });
  });
  await page.goto(path);
  const main = page.getByRole('main');
  await expect(main.locator('tbody')).toContainText('北区石材');
  await expect(main.locator('.t-tabs')).toHaveCount(0);
  await expect(main.getByText(/^(新增|编辑|停用|删除|操作)$/)).toHaveCount(0);
  expect(requests).toEqual(['/api/admin/supplier-warehouses']);
});

test('a late platform delete check cannot target the supplier warehouse with the same id', async ({ page }) => {
  await login(page, [...grants, ...supplierGrants]);
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  await page.route('**/api/admin/warehouses', route => route.fulfill({ json: { code: 0, data: [warehouse] } }));
  await page.route('**/api/admin/warehouses/1/delete-check', async route => {
    await pending;
    await route.fulfill({ json: { code: 0, data: warehouse } });
  });
  await page.route('**/api/admin/supplier-warehouses', route => route.fulfill({
    json: { code: 0, data: [{ ...warehouse, supplierId: 42, supplierName: '番禺石材', name: '', code: '' }] },
  }));
  await page.goto(path);
  const main = page.getByRole('main');
  const sent = page.waitForRequest('**/api/admin/warehouses/1/delete-check');
  await main.getByText('删除', { exact: true }).click();
  await sent;
  await main.getByText('外部供应商仓库', { exact: true }).click();
  await expect(main.locator('tbody')).toContainText('番禺石材');
  const received = page.waitForResponse('**/api/admin/warehouses/1/delete-check');
  finish();
  await (await received).finished();
  await main.getByPlaceholder('请输入所属供应商').fill('番禺');
  await expect(page.locator('.t-dialog:visible')).toHaveCount(0);
  await expect(main.locator('tbody')).not.toContainText('广州中心仓');
});

test('external warehouse confirmations prefer the name, then the code, without supplier or address', async ({ page }) => {
  await login(page, supplierGrants);
  const named = { ...warehouse, supplierId: 42, supplierName: '番禺石材' };
  const coded = { ...named, id: 2, name: '', code: 'GZ-02', status: 'disabled' };
  const records = [named, coded];
  await page.route('**/api/admin/supplier-warehouses**', route => {
    const request = route.request();
    expect(request.method()).toBe('GET');
    const match = request.url().match(/\/(\d+)\/(?:status|delete)-check$/);
    const data = match ? records.find(row => row.id === Number(match[1])) : records;
    return route.fulfill({ json: { code: 0, data } });
  });
  await page.goto(path);
  const dialog = page.locator('.t-dialog:visible');
  for (const record of records) {
    const row = page.getByRole('main').locator('tbody tr').filter({ hasText: record.code });
    for (const action of [record.status === 'enabled' ? '停用' : '启用', '删除']) {
      await row.getByText(action, { exact: true }).click();
      await expect(dialog.getByText(`是否${action}仓库？`, { exact: true })).toBeVisible();
      await expect(dialog.locator('.t-dialog__body')).toHaveText(`是否${action}仓库“${record.name || record.code}”？`);
      await expect(dialog.getByRole('button', { name: '确认' + action })).toBeVisible();
      await dialog.getByRole('button', { name: '取消' }).click();
      await expect(dialog).toHaveCount(0);
    }
  }
});
