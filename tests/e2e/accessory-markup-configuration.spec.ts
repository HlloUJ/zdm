import { productWarehouseUrl } from './product-test-navigation';
import { checkDecimalEditing } from './decimal-editing';
import { expect, test } from '@playwright/test';

const seedLogin = async (page: import('@playwright/test').Page, permissions: string[], roles = ['ADMIN']) => {
  await page.addInitScript(
    ({ permissionValues, roleValues }) => {
      window.localStorage.setItem('zdm-admin-token', 'dev-token');
      window.localStorage.setItem(
        'zdm-admin-user',
        JSON.stringify({
          id: 1,
          name: '价格测试员',
          clientCode: location.pathname === '/markup-configuration' || location.pathname.startsWith('/supply-chain/') ? 'supply-chain' : 'admin',
          roles: roleValues,
          permissions: permissionValues,
          dataPermission: 'all',
        }),
      );
    },
    { permissionValues: permissions, roleValues: roles },
  );
};

const mockMarkupConfigurations = async (page: import('@playwright/test').Page, linked = true) => {
  const levels = [
    {id:3,name:'城市中心店',coefficients:{finished:1.3,accessory:1.4,slab:1.2},storeCount:linked?1:0,status:'enabled'},
    {id:4,name:'区域合作店',coefficients:{finished:1.1,accessory:1.6,slab:1.05},storeCount:0,status:'enabled'},
  ];
  await page.route('**/api/admin/store-levels**',async route=>{
    const req=route.request();
    const path=new URL(req.url()).pathname;
    const id=Number(path.split('/').at(-2));
    let data:unknown=levels;
    if(path.endsWith('/delete-preview')){
      if(levels.find(l=>l.id===id)?.storeCount) return route.fulfill({status:400,headers:{'X-Zdm-Operation-Blocked':'true'},json:{code:400,message:'该门店级别仍有 1 家门店关联，其中正常经营门店 0 家，已归档门店 1 家，暂不能删除'}});
      data={finished:{total:2},accessory:{total:3},slab:{total:4}};
    } else if(path.endsWith('/disable-preview')) data=true;
    else if(path.endsWith('/status')){
      const current=levels.find(l=>l.id===id)!;
      current.status=req.postDataJSON().status;
      data=current;
    } else if(path.endsWith('/reorder')){
      levels.splice(0,levels.length,...req.postDataJSON().orderedIds.map((key:number)=>levels.find(l=>l.id===key)!));
    } else if(req.method()==='DELETE'){
      levels.splice(levels.findIndex(l=>l.id===Number(path.split('/').at(-1))),1);
      data=true;
    } else if(req.method()==='POST')data={id:5,...req.postDataJSON()};
    await route.fulfill({json:{code:0,data}});
  });
  // Both commodity tabs are mocked; opening the default tab never contacts a shared backend.
  await page.route('**/api/admin/finished-markup-configurations**', (route) =>
    route.fulfill({ json: { code: 0, data: [] } }),
  );
  await page.route('**/api/admin/finished-guide-price-setting', (route) =>
    route.fulfill({ json: { code: 0, data: null } }),
  );
  const storeLevels = [
    { id: 11, name: '城市中心店', status: 'enabled', sortOrder: 1 },
    { id: 12, name: '区域合作店', status: 'enabled', sortOrder: 2 },
    { id: 13, name: '社区门店', status: 'enabled', sortOrder: 3 },
  ];
  const finished = [
    {
      id: 3,
      storeLevelId: 11,
      name: '城市中心店',
      priceCoefficient: 1.3,
      sortOrder: 1,
      createdByAccountId: 99,
      createdByName: '其他运营员工',
      status: 'enabled' as 'enabled' | 'disabled',
    },
    {
      id: 4,
      storeLevelId: 12,
      name: '区域合作店',
      priceCoefficient: 1.1,
      sortOrder: 2,
      createdByAccountId: 99,
      createdByName: '其他运营员工',
      status: 'enabled' as 'enabled' | 'disabled',
    },
  ];
  const slabs = [
    {
      id: 2,
      storeLevelId: 11,
      name: '城市中心店',
      priceCoefficient: 1.2,
      sortOrder: 1,
      createdByAccountId: 99,
      createdByName: '其他运营员工',
      status: 'enabled' as 'enabled' | 'disabled',
      autoReferenceCount: 4,
    },
    {
      id: 6,
      storeLevelId: 12,
      name: '区域合作店',
      priceCoefficient: 1.05,
      sortOrder: 2,
      createdByAccountId: 99,
      createdByName: '其他运营员工',
      status: 'enabled' as 'enabled' | 'disabled',
      autoReferenceCount: 0,
    },
  ];
  await page.route('**/api/admin/store-levels/pricing-options', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ code: 0, message: 'ok', data: storeLevels }),
    });
  });
  await page.route('**/api/admin/accessory-markup-configurations**', async (route) => {
    if (route.request().url().endsWith('/delete-check')) {
      const id = Number(new URL(route.request().url()).pathname.split('/').at(-2));
      return route.fulfill({ json: { code: 0, data: finished.some((row) => row.id === id) } });
    }
    if (route.request().method() === 'PATCH' && route.request().url().endsWith('/status')) {
      const id = Number(new URL(route.request().url()).pathname.split('/').at(-2));
      const row = finished.find((item) => item.id === id)!;
      row.status = route.request().postDataJSON().status;
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, message: 'ok', data: row }),
      });
    }
    if (route.request().method() === 'PATCH' && route.request().url().endsWith('/reorder')) {
      const orderedIds = route.request().postDataJSON().orderedIds as number[];
      const orderedRows = orderedIds.map((id) => finished.find((item) => item.id === id)!);
      finished.splice(0, finished.length, ...orderedRows);
    }
    if (route.request().method() === 'DELETE') {
      const id = Number(new URL(route.request().url()).pathname.split('/').at(-1));
      const index = finished.findIndex((item) => item.id === id);
      if (index >= 0) finished.splice(index, 1);
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, message: 'ok', data: true }),
      });
    }
    if (route.request().method() === 'POST') {
      const payload = route.request().postDataJSON();
      const level = storeLevels.find((item) => item.id === payload.storeLevelId)!;
      finished.push({
        id: 5,
        name: level.name,
        createdByAccountId: 1,
        createdByName: '运营管理员',
        sortOrder: finished.length + 1,
        status: 'enabled',
        ...payload,
      });
    }
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ code: 0, message: 'ok', data: finished }),
    });
  });
  await page.route('**/api/admin/slab-markup-configurations**', async (route) => {
    if (route.request().method() === 'PATCH' && route.request().url().endsWith('/reorder')) {
      const orderedIds = route.request().postDataJSON().orderedIds as number[];
      const orderedRows = orderedIds.map((id) => slabs.find((item) => item.id === id)!);
      slabs.splice(0, slabs.length, ...orderedRows);
    }
    if (route.request().method() === 'PATCH' && route.request().url().endsWith('/status')) {
      const id = Number(new URL(route.request().url()).pathname.split('/').at(-2));
      const row = slabs.find((item) => item.id === id)!;
      row.status = route.request().postDataJSON().status;
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, message: 'ok', data: row }),
      });
    }
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ code: 0, message: 'ok', data: slabs }),
    });
  });
  await page.route('**/api/admin/accessory-guide-price-setting', async (route) => {
    const coefficient = route.request().method() === 'PUT' ? route.request().postDataJSON().priceCoefficient : 1.5;
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        code: 0,
        message: 'ok',
        data: { id: 1, priceCoefficient: coefficient },
      }),
    });
  });
  await page.route('**/api/admin/slab-guide-price-setting', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ code: 0, message: 'ok', data: { id: 2, priceCoefficient: 1.4 } }),
    });
  });
};

test('配件价格配置随级别统一增删、停用和排序，指导价独立维护', async ({ page }) => {
  await seedLogin(page, ['all'], ['SUPER_ADMIN']);
  await mockMarkupConfigurations(page);
  await page.goto(productWarehouseUrl('/markup-configuration'));
  await page.locator('.configuration-tabs').getByText('配件指导价', { exact: true }).click();

  await expect(page.getByRole('main').locator('.page-header')).toHaveCount(0);
  await expect(page.getByRole('main').getByText('指导价设置', { exact: true })).toBeVisible();
  const guideCoefficientInput = page.locator('.guide-coefficient-input input');
  await expect(guideCoefficientInput).toHaveValue('1.50');
  await checkDecimalEditing(guideCoefficientInput);
  await guideCoefficientInput.fill('0.5');
  await guideCoefficientInput.blur();
  await expect(page.getByText('价格系数不能小于1.00', { exact: true })).toBeVisible();

  await page.getByText('大板指导价', {exact:true}).click();
  await checkDecimalEditing(page.locator('.guide-coefficient-input input'));
  await expect(page.getByRole('main').getByRole('table')).toHaveCount(0);
  await page.goto('/supply-chain/store-level-coefficient');
  for (const name of ['成品价格系数','配件价格系数','大板价格系数']) {
    await expect(page.getByRole('columnheader',{name})).toBeVisible();
  }
  await expect(page.getByRole('cell', { name: '1.2', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '新增', exact: true })).toHaveCount(0);
  await page.getByRole('row').filter({hasText: '城市中心店'}).getByText('编辑', {exact:true}).click();
  const coeffDialog = page.locator('.t-dialog:visible').filter({hasText:'编辑门店级别价格系数'});
  await expect(coeffDialog.getByPlaceholder('请输入级别名称')).toBeDisabled();
  await expect(coeffDialog.getByPlaceholder('请输入配件价格系数')).toHaveCSS('width',
    await coeffDialog.getByPlaceholder('请输入成品价格系数').evaluate(el=>getComputedStyle(el).width));
  await checkDecimalEditing(coeffDialog.getByPlaceholder('请输入配件价格系数'));
  await coeffDialog.getByPlaceholder('请输入配件价格系数').fill('');
  await coeffDialog.getByPlaceholder('请输入配件价格系数').fill('-1');
  await expect(coeffDialog.getByPlaceholder('请输入配件价格系数')).toHaveValue('');
  await coeffDialog.getByPlaceholder('请输入配件价格系数').fill('1.234');
  await coeffDialog.getByPlaceholder('请输入配件价格系数').blur();
  await expect(coeffDialog.getByPlaceholder('请输入配件价格系数')).toHaveValue('');
  await expect(coeffDialog.getByText('最多输入两位小数', { exact: true })).toHaveCount(0);
  await coeffDialog.getByPlaceholder('请输入配件价格系数').fill('0');
  await coeffDialog.getByPlaceholder('请输入配件价格系数').blur();
  await expect(coeffDialog.getByText('请输入正确的价格系数', { exact: true })).toHaveCount(0);
  await coeffDialog.getByPlaceholder('请输入配件价格系数').fill('0.50');
  await page.goto('/store-level-management');
  for (const name of ['级别名称','关联门店数量']) {
    await expect(page.getByRole('columnheader',{name})).toBeVisible();
  }
  await expect(page.getByRole('columnheader', { name: '序号', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: '状态' })).toBeVisible();
  await expect(page.locator('thead').getByTitle('拖拽排序')).toBeVisible();
  await expect(page.getByRole('cell', { name: '城市中心店', exact: true })).toBeVisible();

  const finishedRow = page.getByRole('row').filter({ hasText: '城市中心店' });
  await expect(finishedRow.locator('td').nth(1)).toHaveText('1');
  const finishedStatusRequest = page.waitForRequest(
    (request) => request.method() === 'PATCH' && request.url().endsWith('/store-levels/3/status'),
  );
  await finishedRow.getByText('停用', { exact: true }).click();
  await expect(page.locator('.zdm-admin-confirm-dialog:visible')).toContainText('是否停用门店级别“城市中心店”？');
  await page.getByRole('button', { name: '确认停用', exact: true }).click();
  expect((await finishedStatusRequest).postDataJSON()).toEqual({ status: 'disabled' });
  await expect(page.getByText('已停用“城市中心店”', { exact: true })).toBeVisible();
  await expect(finishedRow.getByText('停用', { exact: true })).toBeVisible();
  await expect(finishedRow.locator('.t-tag').filter({ hasText: '停用' })).toHaveClass(/t-tag--danger/);
  await expect(finishedRow.getByText('编辑', { exact: true })).toBeVisible();

  const finishedReorderRequest = page.waitForRequest(
    (request) =>
      request.method() === 'PATCH' && request.url().endsWith('/api/admin/store-levels/reorder'),
  );
  await page
    .getByRole('row')
    .filter({ hasText: '城市中心店' })
    .locator('td')
    .nth(1)
    .dragTo(page.getByRole('row').filter({ hasText: '区域合作店' }).locator('td').nth(1));
  expect((await finishedReorderRequest).postDataJSON()).toEqual({ orderedIds: [4, 3] });
  await expect(page.getByText('已更新排序“城市中心店”', { exact: true })).toBeVisible();
  await page.getByText('已更新排序“城市中心店”', { exact: true }).first().waitFor({ state: 'detached' });

  await page.getByRole('button', { name: '新增', exact: true }).click();
  const createDialog = page.locator('.t-dialog:visible').filter({ has: page.getByText('新增门店级别', { exact: true }) });
  await createDialog.getByPlaceholder('请输入级别名称').fill('社区门店');
  await expect(createDialog.getByPlaceholder(/价格系数/)).toHaveCount(0);
  const createRequest = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/api/admin/store-levels'),
  );
  await createDialog
    .getByRole('button', { name: /^确认(?:新增|保存|(?:批量)?(?:下架|调整归属)|配置权限|业务开通|添加属性|邀请员工)$/ })
    .click();
  expect((await createRequest).postDataJSON()).toMatchObject({name:'社区门店', coefficients:{}});

  const secondSlabRow = page.getByRole('row').filter({ hasText: '区域合作店' });
  await expect(secondSlabRow.getByRole('cell', { name: '1', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /价格系数/ })).toHaveCount(0);
  const slabRow = page.getByRole('row').filter({ hasText: '城市中心店' });
  await expect(slabRow.getByText('启用',{exact:true})).toBeVisible();
  await expect(slabRow.locator('.t-tag').filter({ hasText: '停用' })).toHaveClass(/t-tag--danger/);
  await expect(slabRow.getByText('编辑', { exact: true })).toBeVisible();

  await slabRow.getByText('删除', { exact: true }).click();
  await expect(page.getByText('该门店级别仍有 1 家门店关联，其中正常经营门店 0 家，已归档门店 1 家，暂不能删除', { exact: true })).toBeVisible();
  await expect(page.locator('.zdm-admin-confirm-dialog:visible')).toHaveCount(0);

  const unusedSlabRow = page.getByRole('row').filter({ hasText: '区域合作店' });
  await unusedSlabRow.getByText('删除', { exact: true }).click();
  const warning = page.locator('.zdm-admin-confirm-dialog:visible');
  await expect(warning).toContainText('删除后，将同步移除商品中，对应的门店级别价格（包含手动定价）。但商品信息、库存、其他门店级别价格、及历史成交记录不受影响。');
  await expect(warning).toContainText('受影响商品范围：');
  await expect(warning.locator('thead th')).toHaveText(['商品类型', '受影响数量']);
  await expect(warning.locator('tbody td')).toHaveText(['成品现货', '2 条', '配件', '3 条', '大板', '4 条']);
  await expect(warning).toContainText('删除后不可恢复，请谨慎操作。');
  await expect(page.locator('.zdm-admin-confirm-dialog:visible')).toContainText('是否删除门店级别“区域合作店”？');
});

test('指导价只读权限覆盖三类商品', async ({ page }) => {
  await seedLogin(page, ['supply-chain.product-pricing.guide-price-setting.view']);
  await mockMarkupConfigurations(page);
  await page.goto(productWarehouseUrl('/markup-configuration'));

  for (const tab of ['成品指导价', '配件指导价', '大板指导价']) {
    const choice = page.getByRole('group', { name: '指导价类型' }).getByText(tab, { exact: true });
    await expect(choice).toBeVisible();
    await choice.click();
    await expect(page.getByRole('heading', { name: tab, exact: true })).toBeVisible();
    await expect(page.locator('.guide-coefficient-input input')).toBeDisabled();
    await expect(page.getByRole('button', { name: '确认保存' })).toHaveCount(0);
  }
  await expect(page.getByRole('main').getByText('指导价设置', { exact: true })).toBeVisible();
  await expect(page.locator('.guide-coefficient-input input')).toBeDisabled();
  await expect(page.getByRole('button', { name: '确认保存' })).toHaveCount(0);
});

test('价格配置无排序和停启权限时隐藏对应操作', async ({ page }) => {
  await seedLogin(
    page,
    [
      'admin.tenant.store-level-management.view',
      'admin.tenant.store-level-management.edit',
      'admin.tenant.store-level-management.delete',
    ],
    ['MARKUP_OPERATOR'],
  );
  await mockMarkupConfigurations(page, false);
  await page.goto('/store-level-management');

  const row = page.getByRole('row').filter({ hasText: '城市中心店' });
  await expect(row.getByText('编辑', { exact: true })).toBeVisible();
  await expect(row.getByText('删除', { exact: true })).toBeVisible();
  await expect(row.getByText('停用', { exact: true })).toHaveCount(0);
  await expect(page.locator('.zdm-row-sort-table')).toHaveCount(0);

  await row.getByText('删除', { exact: true }).click();
  await expect(page.locator('.zdm-admin-confirm-dialog:visible')).toContainText('是否删除门店级别“城市中心店”？');
  const deleteRequest = page.waitForRequest(
    (request) =>
      request.method() === 'DELETE' && request.url().endsWith('/api/admin/store-levels/3'),
  );
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await deleteRequest;
  await expect(page.getByRole('row').filter({ hasText: '城市中心店' })).toHaveCount(0);
});
