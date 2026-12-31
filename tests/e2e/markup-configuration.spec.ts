import { productWarehouseUrl } from './product-test-navigation';
import { checkDecimalEditing } from './decimal-editing';
import { expect, test } from '@playwright/test';
import { clickOpenedDialogConfirmation, waitForOpenedDialog } from './dialog-confirmation';

import { installAdminApiMocks } from './admin-api-mocks';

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
  await page.route('**/api/admin/finished-markup-configurations**', async (route) => {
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
  await page.route('**/api/admin/accessory-guide-price-setting', (route) =>
    route.fulfill({ json: { code: 0, data: { id: 3, priceCoefficient: 2.5 } } }),
  );
  await page.route('**/api/admin/finished-guide-price-setting', async (route) => {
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

test('成品价格配置随级别统一增删、停用和排序，指导价独立维护', async ({ page }) => {
  await seedLogin(page, ['all'], ['SUPER_ADMIN']);
  await mockMarkupConfigurations(page);
  await page.goto(productWarehouseUrl('/markup-configuration'));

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
  await checkDecimalEditing(coeffDialog.getByPlaceholder('请输入成品价格系数'));
  await coeffDialog.getByPlaceholder('请输入成品价格系数').fill('');
  await coeffDialog.getByPlaceholder('请输入成品价格系数').fill('-1');
  await expect(coeffDialog.getByPlaceholder('请输入成品价格系数')).toHaveValue('');
  await coeffDialog.getByPlaceholder('请输入成品价格系数').fill('1.234');
  await coeffDialog.getByPlaceholder('请输入成品价格系数').blur();
  await expect(coeffDialog.getByPlaceholder('请输入成品价格系数')).toHaveValue('');
  await expect(coeffDialog.getByText('最多输入两位小数', { exact: true })).toHaveCount(0);
  await coeffDialog.getByPlaceholder('请输入成品价格系数').fill('0');
  await coeffDialog.getByPlaceholder('请输入成品价格系数').blur();
  await expect(coeffDialog.getByText('请输入正确的价格系数', { exact: true })).toHaveCount(0);
  await coeffDialog.getByPlaceholder('请输入成品价格系数').fill('0.50');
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

test('指导价设置直接进入 03 号方案，统一保存权限分别保存三类指导价', async ({ page }) => {
  const prefix = 'supply-chain.product-pricing.guide-price-setting';
  await seedLogin(page, [prefix + '.view', prefix + '.save']);
  const writes: [string, number][] = [];
  const kinds = ['finished', 'accessory', 'slab'];
  const labels = ['成品指导价', '配件指导价', '大板指导价'];
  for (const type of kinds) {
    await page.route('**/api/admin/' + type + '-guide-price-setting', async route => {
      const request = route.request();
      const priceCoefficient = request.method() === 'PUT' ? request.postDataJSON().priceCoefficient : 2;
      if (request.method() === 'PUT') writes.push([type, priceCoefficient]);
      await route.fulfill({ json: { code: 0, data: { priceCoefficient } } });
    });
  }
  await page.goto(productWarehouseUrl('/markup-configuration'));
  const choices = page.getByRole('group', { name: '指导价类型' }).getByRole('button');
  await expect(choices).toHaveCount(3);
  await expect(page.locator('.top-nav')).toHaveCSS('margin-bottom', '0px');
  await expect(page.locator('.guide > header')).toHaveCSS('margin-bottom', '24px');
  for (const [i, label] of labels.entries()) {
    const choice = choices.nth(i);
    await expect(choice).toContainText(label);
    await choice.click();
    await expect(page.getByRole('heading', { name: label, exact: true })).toBeVisible();
    const coefficient = page.locator('.guide-coefficient-input input');
    await expect(coefficient).toHaveValue('2.00');
    await coefficient.fill(String(i + 3));
    await coefficient.blur();
    await expect(page.locator('.inline-example b')).toHaveText('¥' + (i + 3) + '00.00');
    await page.getByRole('button', { name: '确认保存', exact: true }).click();
    await expect(choice.locator('.saved')).toHaveText((i + 3).toFixed(2));
  }
  expect(writes).toEqual([['finished', 3], ['accessory', 4], ['slab', 5]]);
});

test('指导价查看权限覆盖全部页签，级别序号随实际记录跨页连续', async ({ page }) => {
  await seedLogin(page, ['supply-chain.product-pricing.guide-price-setting.view','admin.tenant.store-level-management.view']);
  await mockMarkupConfigurations(page);
  const records = Array.from({ length: 12 }, (_, index) => ({
    id: 100 + index,
    storeLevelId: 50 + index,
    name: `门店级别${index + 1}`,
    sortOrder: (index + 1) * 10,
    priceCoefficient: 1.5,
    status: 'enabled',
  }));
  await page.route('**/api/admin/store-levels', (route) =>
    route.fulfill({ json: { code: 0, data: records } }),
  );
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
  await page.goto('/store-level-management');
  const table = page.getByRole('main').getByRole('table');
  await expect(table.getByRole('columnheader').first()).toHaveText('序号');
  const numbers = table.locator('tbody tr > td:first-child');
  await expect(numbers).toHaveText(records.slice(0, 10).map((_, index) => String(index + 1)));
  await page.locator('main .t-pagination__btn-next').click();
  await expect(numbers).toHaveText(['11', '12']);
  const firstRowOnSecondPage = table.getByRole('row').filter({ hasText: '门店级别11' });
  await expect(firstRowOnSecondPage.getByRole('cell').first()).toHaveText('11');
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
    (request) => request.method() === 'DELETE' && request.url().endsWith('/api/admin/store-levels/3'),
  );
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await deleteRequest;
  await expect(page.getByRole('row').filter({ hasText: '城市中心店' })).toHaveCount(0);
});

test('大板隐藏已删除级别历史价格，启用级别缺失价格不预计算', async ({ page }) => {
  await seedLogin(page, ['all'], ['SUPER_ADMIN']);
  await installAdminApiMocks(page);
  await page.route('**/api/admin/slab-markup-configurations/options', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        code: 0,
        message: 'ok',
        data: [{ id: 8, storeLevelId: 1, name: '当前发布模板', priceCoefficient: 1.2, status: 'enabled' }],
      }),
    });
  });
  const slabFixture = {
    id: 901,
    name: '独立价格大板',
    serialNo: 'SLAB-SNAPSHOT-901',
    warehouse: '平台仓',
    publisherType: '平台发布',
    createdByName: '运营管理员',
    costPrice: 100,
    guidePrice: 150,
    guidePriceCoefficient: 1.5,
    markupPrices: [
      {
        storeLevelId: 99,
        storeLevelName: '历史门店级别',
        priceCoefficient: 1.75,
        costPrice: 100,
        price: 175,
        priceSource: 'manual',
      },
    ],
    status: 'warehouse',
  };
  await page.route('**/api/admin/slabs/pricing', (route) =>
    route.fulfill({json: {code: 0, data: [slabFixture]}}));

  await page.goto('/supply-chain/slab-pricing');
  const board = page.locator('.sheet-board');
  const row = board.getByRole('row', { name: /独立价格大板/ });
  await expect(row).toBeVisible();
  await expect(board).not.toContainText('历史门店级别');
  await expect(board).not.toContainText('当前发布模板');
  await expect(row).not.toContainText('175.00');

  await page.reload();
  await expect(row).toBeVisible();
  await expect(board).not.toContainText('历史门店级别');
  for (const level of ['1级', '2级']) {
    await expect(row.getByLabel('901 ' + level + '，系数')).toBeEmpty();
    await expect(row.getByLabel('901 ' + level + '，门店拿货价')).toBeEmpty();
  }
  // 未保存的价格保持空白，确认跟随后才使用当前配置。
  const source = row.locator('[data-price="level_1"]').getByRole('button');
  await expect(source).toHaveAccessibleName('手工价格，点击切换跟随配置');
  await source.click();
  const dialog = page.locator('.t-dialog:visible').filter({ hasText: '是否切换为跟随价格配置？' });
  await clickOpenedDialogConfirmation(dialog, '确认更改价格浮动方式');
  await expect(dialog).toHaveCount(0);
  await expect(source).toHaveAccessibleName('跟随配置，点击切换手工价格');
  await expect(row.getByLabel('901 1级，系数')).toHaveText('1.20');
  await expect(row.getByLabel('901 1级，门店拿货价')).toHaveText('120.00');
  await expect(row.getByLabel('901 2级，门店拿货价')).toBeEmpty();
});

test('大板缺少中间级别价格时仍按门店级别顺序展示', async ({ page }) => {
  await seedLogin(page, ['all'], ['SUPER_ADMIN']);
  await installAdminApiMocks(page);
  await page.route('**/api/admin/slabs/form-options', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        code: 0,
        message: 'ok',
        data: {
          varieties: [],
          origins: [],
          textures: [],
          colorCategories: [],
          grades: [],
          storeLevels: [
            { id: 1, label: '1级', status: 'enabled' },
            { id: 2, label: '2级', status: 'enabled' },
            { id: 3, label: '3级', status: 'enabled' },
          ],
        },
      }),
    });
  });
  await page.route('**/api/admin/slab-markup-configurations/options', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        code: 0,
        message: 'ok',
        data: [
          { id: 11, storeLevelId: 1, name: '1级', priceCoefficient: 1.1, status: 'enabled' },
          { id: 12, storeLevelId: 2, name: '2级', priceCoefficient: 1.2, status: 'enabled' },
          { id: 13, storeLevelId: 3, name: '3级', priceCoefficient: 1.3, status: 'enabled' },
        ],
      }),
    });
  });
  const slabFixture = {
    id: 902,
    name: '缺失中间级别价格大板',
    serialNo: 'SLAB-SNAPSHOT-902',
    warehouse: '平台仓',
    publisherType: '平台发布',
    costPrice: 100,
    guidePrice: 150,
    guidePriceCoefficient: 1.5,
    markupPrices: [
      {
        storeLevelId: 1,
        storeLevelName: '1级',
        priceCoefficient: 1.1,
        costPrice: 100,
        price: 110,
        priceSource: 'auto',
        sourceConfigurationId: 11,
      },
      {
        storeLevelId: 3,
        storeLevelName: '3级',
        priceCoefficient: 1.3,
        costPrice: 100,
        price: 130,
        priceSource: 'auto',
        sourceConfigurationId: 13,
      },
    ],
    status: 'warehouse',
  };
  await page.route('**/api/admin/slabs/pricing', (route) =>
    route.fulfill({json: {code: 0, data: [slabFixture]}}));

  await page.goto('/supply-chain/slab-pricing');
  const board = page.locator('.sheet-board');
  const row = board.getByRole('row', { name: /缺失中间级别价格大板/ });
  await expect(board.getByRole('columnheader').filter({ hasText: /^[123]级$/ })).toHaveText(['1级', '2级', '3级']);
  await expect(row.locator('[data-price^="level_"]')).toHaveCount(3);
  await expect(row.getByLabel('902 1级，门店拿货价')).toHaveText('110.00');
  await expect(row.getByLabel('902 2级，门店拿货价')).toBeEmpty();
  await expect(row.getByLabel('902 3级，门店拿货价')).toHaveText('130.00');
});

for (const scope of ['finished', 'accessory', 'slab'] as const) {
  test(`${scope} 门店级别首次配置价格系数的校验和保存提示`, async ({ page }) => {
    await seedLogin(page, ['all'], ['SUPER_ADMIN']);
    const unmocked: string[] = [];
    await page.route('**/api/**', (route) => {
      unmocked.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
      return route.abort('blockedbyclient');
    });
    await installAdminApiMocks(page);
    await mockMarkupConfigurations(page);
    await page.route('**/api/admin/accessory-guide-price-setting', (route) =>
      route.fulfill({ json: { code: 0, data: { id: 3, priceCoefficient: 1.5 } } }),
    );
    await page.route('**/api/admin/store-levels/coefficients', route => route.fulfill({json:{code:0,
      data:[{id:5,name:'社区门店',storeCount:0,status:'enabled',coefficients:{finished:null,accessory:null,slab:null}}]}}));
    await page.goto('/supply-chain/store-level-coefficient');
    await page.getByRole('row').filter({hasText:'社区门店'}).getByText('编辑',{exact:true}).click();
    const dialog = page.locator('.t-dialog:visible').filter({hasText:'编辑门店级别价格系数'});
    await waitForOpenedDialog(dialog);
    for(const [key,type] of Object.entries({finished:'成品',accessory:'配件',slab:'大板'})) {
      if (key!==scope) await dialog.getByPlaceholder('请输入'+type+'价格系数').fill('1.50');
    }
    await dialog.getByRole('button',{name:'确认保存',exact:true}).click();
    const field = dialog.getByPlaceholder('请输入'+{finished:'成品',slab:'大板',accessory:'配件'}[scope]+'价格系数');
    await expect(field).toBeVisible();
    const warning=page.locator('.zdm-admin-feedback');
    await expect(warning).toHaveText('表单校验未通过，请检查标红字段');
    await expect(warning).toHaveCount(0);
    await field.fill('1.50');
    await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
    await expect(page.locator('.zdm-admin-feedback')).toHaveText('修改成功');
    await expect(page.locator('.zdm-admin-feedback')).toHaveCount(1);
    expect(unmocked).toEqual([]);
  });
}
