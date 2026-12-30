import { expect, test, type Page } from '@playwright/test';
import { verifiedFunctionCatalog } from '../../src/services/functionCatalogAdminData';
import { installAdminApiMocks } from './admin-api-mocks';

const supplierLabel = verifiedFunctionCatalog.find((item) => item.value === 'admin.supplier-management')!.label;
const supplierView = 'admin.supplier-management.view';
const typePrefix = 'supply-chain.supplier-supply-type-management';
const manageTypes = `${typePrefix}.manage`;
const listPath = '/supplier-management';
const typesPath = '/supplier-supply-type-management';

async function useSupplierPermissions(page: Page, permissions: string[]) {
  await page.addInitScript((permissions) => {
    localStorage.setItem('zdm-admin-token', 'dev-token');
    localStorage.setItem('zdm-admin-user', JSON.stringify({
      clientCode: 'supply-chain', id: 4, name: '张飞', roles: ['OPERATION_MANAGER'], permissions, dataPermission: 'all',
    }));
  }, permissions);
  await installAdminApiMocks(page);
}

test('返回供应商管理保留已查条件、待查输入与页码并加载最新供货类型', async ({ page }) => {
  await useSupplierPermissions(page, [supplierView, manageTypes, 'admin.supplier-management.create']);
  const suppliers = Array.from({ length: 12 }, (_, i) => ({
    id: i + 1, name: i === 0 ? '其他企业' : '测试企业' + i, supplyTypeIds: [1], supplyTypes: [{ id: 1, name: '大板' }],
    contactName: '李先生', contactPhone: '15900000001', status: 'enabled',
  }));
  await page.route('**/api/admin/suppliers', route => route.fulfill({ json: { code: 0, data: suppliers } }));
  await page.goto(listPath);
  const menu = page.locator('.side-nav');
  await expect(menu.getByText(supplierLabel, { exact: true })).toBeVisible();
  await expect(menu.getByText('供应商供货类型管理', { exact: true })).toHaveCount(0);
  await expect(page.locator('.toolbar-actions button')).toHaveText(['新增', '供货类型管理']);
  const name = page.getByPlaceholder('请输入供应商名称');
  await name.fill('测试企业');
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await page.locator('.t-pagination__pager').getByText('2', { exact: true }).click();
  await expect(page.getByText('测试企业11', { exact: true })).toBeVisible();
  await name.fill('尚未查询');
  await page.getByRole('button', { name: '供货类型管理', exact: true }).click();
  await expect(page).toHaveURL(typesPath);
  await expect(menu.locator('[data-menu-path="/supplier-management"]')).toHaveClass(/t-is-active/);
  await expect(page.getByRole('row').filter({ hasText: '大板' })).toBeVisible();
  await expect(page.getByRole('button', { name: '新增', exact: true })).toBeVisible();
  const typeRow = page.getByRole('row').filter({ hasText: '大板' });
  await expect(typeRow.locator('.t-link')).toHaveText(['编辑', '停用', '删除']);
  await page.route('**/api/admin/supplier-supply-types', route => route.fulfill({
    json: { code: 0, data: [{ id: 1, name: '大板', status: 'enabled' }, { id: 3, name: '新类型', status: 'enabled' }] },
  }));
  await page.getByText('返回供应商管理', { exact: true }).click();
  await expect(page).toHaveURL(listPath);
  await expect(name).toHaveValue('尚未查询');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.getByText('测试企业11', { exact: true })).toBeVisible();
  await page.getByPlaceholder('请选择供货类型').click();
  await expect(page.locator('.t-select-option:visible').filter({ hasText: '新类型' })).toBeVisible();
});

test('只有供应商查看权限仍可筛选类型，原类型地址不能越权进入', async ({ page }) => {
  await useSupplierPermissions(page, [supplierView]);
  await page.goto(typesPath);
  await expect(page).toHaveURL(listPath);
  await expect(page.getByText('装点猫大板供应商', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '供货类型管理' })).toHaveCount(0);
  await page.getByPlaceholder('请选择供货类型').click();
  await expect(page.locator('.t-select-option:visible').filter({ hasText: '大板' })).toBeVisible();
});

test('仅有供货类型管理权时供应商管理直达原类型页，不加载供应商数据', async ({ page }) => {
  await useSupplierPermissions(page, [manageTypes]);
  const requests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/admin/suppliers') requests.push(request.url());
  });
  await page.goto(listPath);
  await expect(page).toHaveURL(typesPath);
  await expect(page.locator('.side-nav [data-menu-path="/supplier-supply-type-management"]')).toHaveText(supplierLabel);
  await expect(page.getByRole('row').filter({ hasText: '大板' })).toBeVisible();
  await expect(page.getByText('返回供应商管理', { exact: true })).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('供货类型管理不授予供应商新增权限，浏览器可返回供应商页', async ({ page }) => {
  await useSupplierPermissions(page, [supplierView, manageTypes]);
  await page.goto(listPath);
  await expect(page.getByRole('button', { name: '新增', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '供货类型管理', exact: true }).click();
  await expect(page).toHaveURL(typesPath);
  await page.goBack();
  await expect(page.getByText('装点猫大板供应商', { exact: true })).toBeVisible();
});

test('旧的部分类型授权不能进入管理页', async ({ page }) => {
  await useSupplierPermissions(page, [supplierView, `${typePrefix}.view`, `${typePrefix}.create`]);
  await page.goto(typesPath);
  await expect(page).toHaveURL(listPath);
  await expect(page.getByRole('button', { name: '供货类型管理' })).toHaveCount(0);
});

test('旧完整权限从原类型地址直接访问时，返回仍进入供应商管理', async ({ page }) => {
  const legacy = ['view', 'create', 'edit', 'toggle-status', 'delete'].map((action) => `${typePrefix}.${action}`);
  await useSupplierPermissions(page, [supplierView, ...legacy]);
  await page.goto(typesPath);
  await page.getByText('返回供应商管理', { exact: true }).click();
  await expect(page).toHaveURL(listPath);
  await expect(page.getByText('装点猫大板供应商', { exact: true })).toBeVisible();
});

test('两项权限均未分配时不显示菜单，也不能从原地址访问', async ({ page }) => {
  await useSupplierPermissions(page, []);
  for (const path of [listPath, typesPath]) {
    await page.goto(path);
    await expect(page).toHaveURL('/dashboard');
    await expect(page.locator('.side-nav')).toBeVisible();
    await expect(page.locator('.side-nav').getByText(supplierLabel, { exact: true })).toHaveCount(0);
    await expect(page.locator('.side-nav').getByText('供应商供货类型管理', { exact: true })).toHaveCount(0);
  }
});
