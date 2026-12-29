import { productWarehouseUrl } from './product-test-navigation';
import { expect, test, type Page } from '@playwright/test';
import { installAdminApiMocks } from './admin-api-mocks';

const scope = (state: string) => ({ offShelf: 'off-shelf', soldOut: 'sold-out' })[state] || state;
const prefix = 'admin.slab-management.';
const sourceLabel = (source: string) =>
  source === 'purged'
    ? '该商品已被供应链彻底删除'
    : source === 'recycle'
      ? '该商品已被供应链放入回收站'
      : source === 'selling' ? '供应链已上架该商品' : '该商品已被供应链放入仓库';
async function setup(page: Page, status: string, detail = true, batch = false) {
  await installAdminApiMocks(page);
  const permissions = [prefix + 'selling.view', prefix + scope(status) + '.view'];
  if (batch) permissions.push(prefix + scope(status) + '.batch-off-shelf');
  if (detail) permissions.push(prefix + scope(status) + '.detail');
  await page.addInitScript((permissions) => {
    localStorage.setItem('zdm-admin-token', 'dev-token');
    localStorage.setItem(
      'zdm-admin-user',
      JSON.stringify({
        id: 2,
        clientCode: 'admin',
        name: '大板验收',
        roles: ['OPERATOR'],
        permissions,
        dataPermission: 'all',
      }),
    );
  }, permissions);
  const record = {
    id: 99601,
    name: '协同大板',
    serialNo: 'SLAB-COLLAB',
    status,
    sourceStatus: status,
    effectiveStatus: status,
    upstreamStates: [],
    sourceMessage: null,
    stock: status === 'soldOut' ? 0 : 1,
    costPrice: 10,
    lengthMm: 3000,
    widthMm: 1500,
    thicknessMm: 20,
    createdAt: '2026-09-21T09:00:00',
    offShelfRecords: [],
  };
  await page.route('**/api/admin/slabs', (route) => route.fulfill({ json: { code: 0, data: [record] } }));
  await page.route('**/api/admin/slabs/99601', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: {
          ...record,
          name: '最新协同大板',
          offShelfRecords: [
            {
              id: 91,
              standardReason: '价格调整',
              detailReason: '历史说明',
              offShelvedByName: '历史操作人',
              offShelvedAt: '2026-09-20T09:00:00',
            },
          ],
          sourceOffShelfRecords: [{ id: 1, standardReason: '库存异常', detailReason: '待核对库存' }],
        },
      },
    }),
  );
  await page.route('**/api/admin/slabs/action-check', (route) => route.fulfill({ json: { code: 0, data: true } }));
  const initialList = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/admin/slabs');
  await page.goto('/slab-management?tab=' + status);
  expect((await initialList).ok()).toBe(true);
  const main = page.getByRole('main');
  await expect(main.locator('.status-tabs')).toHaveCount(0);
  await expect(main.getByRole('columnheader', { name: '上架时间' })).toBeVisible();
  await expect(main.getByText('协同大板', { exact: true })).toHaveCount(status === 'selling' ? 1 : 0);
}
for (const status of ['warehouse', 'selling', 'soldOut']) {
  test(`运营 ${status} 详情读取最新数据且不提供编辑`, async ({ page }) => {
    await setup(page, status);
    if (status !== 'selling') {
      await expect(page.getByRole('main').locator('.table-actions')).toHaveCount(0);
      return;
    }
    await page.getByRole('main').locator('.table-actions').getByText('详情', { exact: true }).click();
    const drawer = page.locator('.t-drawer--open').filter({ hasText: '大板详情' });
    await expect(drawer.getByText('最新协同大板', { exact: true })).toBeVisible();
    await expect(drawer.getByRole('button', { name: '查看历史下架原因', exact: true })).toHaveCount(0);
    await expect(drawer.locator('.t-card__title')).toHaveText(['图文描述', '基础信息', '销售信息']);
    await expect(drawer.locator('.slab-detail-section-title')).toHaveCount(0);
    await expect(drawer.getByText('库存异常', { exact: true })).toHaveCount(0);
    await expect(drawer.getByText('待核对库存', { exact: true })).toHaveCount(0);
    await expect(drawer.getByRole('button', { name: /^确认(?:新增|保存|配置权限)$/, exact: true })).toHaveCount(0);
  });
}
for (const status of ['warehouse', 'selling', 'soldOut']) {
  test('运营旧编辑和删除权限不再允许修改或读取详情 ' + status, async ({ page }) => {
    await setup(page, status, false);
    await page.addInitScript((prefix) => {
      const user = JSON.parse(localStorage.getItem('zdm-admin-user')!);
      user.permissions.push(...['selling.edit', 'warehouse.edit', 'warehouse.shelf', 'recycle.purge',
        'warehouse.batch-shelf', 'warehouse.batch-delete', 'selling.delete'].map(action => prefix + action));
      localStorage.setItem('zdm-admin-user', JSON.stringify(user));
    }, prefix);
    await page.reload();
    const main = page.getByRole('main');
    await expect(main.getByText('协同大板', {exact:true})).toHaveCount(status === 'selling' ? 1 : 0);
    await expect(main.getByText(/^(详情|编辑|上架|删除|回收站|批量上架|批量删除|彻底删除)$/)).toHaveCount(0);
    await expect(main.locator('thead,tbody').getByRole('checkbox')).toHaveCount(0);
  });
}

test('运营大板角色目录无状态分组且日志权限可单独授予', async ({ page }) => {
  await setup(page, 'warehouse');
  await page.addInitScript(() => {
    const user = JSON.parse(localStorage.getItem('zdm-admin-user')!);
    user.permissions = ['all'];
    localStorage.setItem('zdm-admin-user', JSON.stringify(user));
  });
  await page.route(/\/api\/admin\/roles(?:\?.*)?$/, (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: [
          {
            id: 2,
            name: '大板运营角色',
            code: 'SLAB_DETAIL_TEST',
            clientCode: 'admin',
            createdByClientCode: 'admin',
            dataScope: 'all',
            status: 'enabled',
            functionPermissions: prefix + 'warehouse.view',
          },
        ],
      },
    }),
  );
  await page.goto(productWarehouseUrl('/role-management'));
  await page.locator('tbody tr').filter({ hasText: '大板运营角色' }).getByText('权限', { exact: true }).click();
  const dialog = page.locator('.t-dialog:visible').filter({ hasText: '配置角色权限' });
  await dialog.locator('.permission-module-list').getByText('商品管理', { exact: true }).click();
  const rows = dialog.locator('.permission-matrix tbody tr');
  const first = rows.filter({ hasText: '大板管理页' }).first();
  await expect(first.locator('.permission-tab-text')).toHaveCount(0);
  const view = first.getByRole('checkbox', { name: '查看', exact: true });
  const log = first.getByRole('checkbox', { name: '操作日志', exact: true });
  await expect(view).not.toBeChecked();
  await expect(first.getByRole('checkbox', { name: '详情', exact: true })).not.toBeChecked();
  await first.getByText('操作日志', { exact: true }).click();
  await expect(log).toBeChecked();
  await expect(view).not.toBeChecked();
  await first.getByText('下架', { exact: true }).click();
  await expect(view).toBeChecked();
  await first.getByText('查看', { exact: true }).click();
  await expect(log).toBeChecked();
  await expect(first.getByRole('checkbox', { name: '下架', exact: true })).not.toBeChecked();
});

test('运营提交下架后刷新本端状态并清除旧选择', async ({ page }) => {
  await setup(page, 'selling', true, true);
  await page.addInitScript(() => {
    const user = JSON.parse(localStorage.getItem('zdm-admin-user')!);
    user.permissions.push('admin.slab-management.selling.off-shelf','admin.slab-management.warehouse.view');
    localStorage.setItem('zdm-admin-user', JSON.stringify(user));
  });
  await page.goto('/slab-management?tab=selling');
  await page.getByRole('main').locator('tbody tr').first().locator('.t-checkbox').click();
  await expect(page.locator('.selection-info')).toHaveText('已选 1 项');
  await expect(page.getByRole('main').locator('tbody tr').first().getByRole('checkbox')).toBeChecked();
  await page.getByRole('main').locator('.table-actions').getByText('下架', { exact: true }).click();
  const dialog = page.locator('.t-dialog:visible');
  await dialog.locator('.t-select').click();
  await page.getByText('库存异常', { exact: true }).last().click();
  await page.route('**/api/admin/slabs/batch-status', (route) =>
    route.fulfill({ json: {code: 0, data: true} }),
  );
  await page.route('**/api/admin/slabs', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: [
          {
            id: 99601,
            name: '协同大板',
            serialNo: 'SLAB-COLLAB',
            status: 'warehouse',
            sourceStatus: 'warehouse',
              upstreamStates: [],
          },
        ],
      },
    }),
  );
  await dialog
    .getByRole('button', {
      name: /^确认(?:新增|保存|(?:批量)?(?:下架|调整归属)|配置权限|业务开通|添加属性|邀请员工)$/,
      exact: true,
    })
    .click();
  const main = page.getByRole('main');
  await expect(main.getByText('协同大板',{exact:true})).toHaveCount(0);
  await expect(main.locator('.status-tabs')).toHaveCount(0);
  await expect(main.getByText(sourceLabel('warehouse'),{exact:true})).toHaveCount(0);
  await expect(main.locator('.selection-info')).toHaveCount(0);
});

for (const alreadyWithdrawn of [true, false]) {
  const message = alreadyWithdrawn ? '大板不存在或不可访问' : '本端商品状态已变化';
  test(`下架前刷新或预检拒绝时展示业务原因并停止提交 ${message}`, async ({ page }) => {
    await setup(page, 'selling');
    await page.addInitScript(() => {
      const user = JSON.parse(localStorage.getItem('zdm-admin-user')!);
      user.permissions.push('admin.slab-management.selling.off-shelf');
      localStorage.setItem('zdm-admin-user', JSON.stringify(user));
    });
    let submissions = 0;
    await page.route('**/api/admin/slabs/batch-status', (route) => {
      submissions++;
      return route.fulfill({ json: { code: 0, data: true } });
    });
    let actionChecks = 0;
    await page.route('**/api/admin/slabs/action-check', (route) => {
      actionChecks++;
      return route.fulfill({
        status: 400,
        headers: { 'X-Zdm-Operation-Blocked': 'true' },
        json: { code: 400, message: '本端商品状态已变化' },
      });
    });
    await page.reload();
    await expect(page.getByRole('main').locator('.table-actions').getByText('下架', { exact: true })).toBeVisible();
    await page.route('**/api/admin/slabs', (route) => {
      if (!alreadyWithdrawn && actionChecks === 0) return route.fallback();
      return route.fulfill({ json: { code: 0, data: [] } });
    });
    await page.getByRole('main').locator('.table-actions').getByText('下架', { exact: true }).click();
    await expect(page.getByRole('main').getByText('协同大板',{exact:true})).toHaveCount(0);
    await expect(page.locator('.t-message.t-is-warning')).toContainText(message);
    expect(actionChecks).toBe(alreadyWithdrawn ? 0 : 1);
    await expect(page.locator('.t-dialog:visible')).toHaveCount(0);
    expect(submissions).toBe(0);
  });
}

test('批量下架初次打开和重新打开不显示校验错误，提交时仍校验', async ({ page }) => {
  await setup(page, 'selling');
  await page.addInitScript(() => {
    const user = JSON.parse(localStorage.getItem('zdm-admin-user')!);
    user.permissions.push('admin.slab-management.selling.batch-off-shelf');
    localStorage.setItem('zdm-admin-user', JSON.stringify(user));
  });
  await page.reload();
  await page.getByRole('main').locator('tbody tr').first().locator('.t-checkbox').click();
  await page.getByRole('button', { name: '批量下架', exact: true }).click();
  const dialog = page.locator('.t-dialog:visible');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.t-form__controls-message')).toHaveCount(0);
  await dialog
    .getByRole('button', {
      name: /^确认(?:新增|保存|(?:批量)?(?:下架|调整归属)|配置权限|业务开通|添加属性|邀请员工)$/,
      exact: true,
    })
    .click();
  await expect(dialog.getByText('请选择下架原因', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '批量下架', exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.t-form__controls-message')).toHaveCount(0);
});

test('运营批量下架部分成功，展示失败原因并清空选择，刷新不重复提交', async ({ page }) => {
  await setup(page, 'selling', true, true);
  const records = [99601, 99602, 99603].map((id) => ({
    id,
    name: `大板${id}`,
    serialNo: String(id),
    status: 'selling',
    sourceStatus: 'selling',
    upstreamStates: [] as {source:string; state:string}[],
    sourceMessage: null as string | null,
  }));
  await page.route('**/api/admin/slabs', (route) => route.fulfill({ json: { code: 0, data: records } }));
  let requests = 0;
  await page.route('**/api/admin/slabs/batch-off-shelf', (route) => {
    requests++;
    expect([...route.request().postDataJSON().ids].sort()).toEqual([99601, 99602, 99603]);
    records[0].status = records[0].sourceStatus = 'warehouse';
    return route.fulfill({
      json: {
        code: 0,
        data: {
          total: 3,
          successCount: 1,
          failureCount: 2,
          failures: [
            { id: 99602, code: 'STATE_CHANGED', reason: '商品状态已变化' },
            { id: 99603, code: 'FORBIDDEN', reason: '当前不可操作' },
          ],
        },
      },
    });
  });
  await page.reload();
  const main = page.getByRole('main');
  await main.locator('thead .t-checkbox').first().click();
  await main.getByRole('button', { name: '批量下架', exact: true }).click();
  const dialog = page.locator('.t-dialog:visible');
  await dialog.locator('.t-select').click();
  await page.getByText('库存异常', { exact: true }).last().click();
  await dialog.getByRole('button',{name:'确认批量下架', exact:true}).click();
  const result = page.locator('.zdm-admin-feedback');
  await expect(result).toContainText('99602 商品状态已变化');
  await expect(result).toContainText('99603 当前不可操作');
  await expect(main.locator('tbody tr').filter({hasText:/大板996/})).toHaveCount(2);
  await expect(main.getByText(sourceLabel('warehouse'),{exact:true})).toHaveCount(0);
  await expect(main.locator('.source-unavailable-overlay')).toHaveCount(0);
  await expect(main.locator('.selection-info')).toHaveCount(0);
  await expect(main.getByRole('button', { name: '批量下架', exact: true })).toBeDisabled();
  expect(requests).toBe(1);
  await page.reload();
  await expect(main.getByText('大板99602', { exact: true })).toBeVisible();
  await expect(result).toBeHidden();
  await expect(main.getByText(sourceLabel('warehouse'),{exact:true})).toHaveCount(0);
  expect(requests).toBe(1);
});

test('彻底删除操作日志显示删除终态，与成品现货一致', async ({ page }) => {
  await setup(page, 'warehouse');
  await page.addInitScript(() => {
    const user = JSON.parse(localStorage.getItem('zdm-admin-user')!);
    user.permissions.push('admin.slab-management.operation-log.view');
    localStorage.setItem('zdm-admin-user', JSON.stringify(user));
  });
  await page.route('**/api/admin/slabs/operation-logs?**', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: {
          records: [
            {
              id: 991,
              slabId: 99601,
              slabName: '已删除大板',
              slabSerialNo: 'SLAB-COLLAB',
              operationType: 'PURGE',
              operationSummary: '彻底删除大板',
              beforeStatus: 'warehouse',
              afterStatus: 'purged',
              operationSource: 'MANUAL',
              operatorClientCode: 'supply-chain',
              operatorName: '大板验收',
              operatedAt: '2026-09-22T09:46:00',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 10,
        },
      },
    }),
  );
  await page.reload();
  await page.getByRole('main').getByText('操作日志', { exact: true }).click();
  await expect(page.locator('.t-drawer--open .operation-log-keyword-filter input')).toHaveAttribute(
    'placeholder',
    '请输入大板名称/ID/大板编号',
  );
  const logRow = page.locator('.t-drawer--open tbody tr').filter({ hasText: '已删除大板' });
  await logRow.getByText('详情', { exact: true }).click();
  await expect(page.locator('.t-dialog:visible')).toContainText('仓库中 → 已彻底删除');
  await expect(page.locator('.t-dialog:visible')).toContainText('供应链协同系统');
});

for (const reason of ['该商品已被供应链下架', '该商品已被供应链删除至回收站', '该商品已被供应链彻底删除']) {
  test(`原遮罩大板使用当前来源且仅查看详情：${reason}`, async ({ page }) => {
    await setup(page, 'selling');
    const record = {
      id: 99601,
      name: '失效时的大板',
      serialNo: 'SLAB-COLLAB',
      status: 'selling',
      sourceStatus: 'selling',
      sourceUnavailable: true, upstreamStates: [{source:'supply-chain',state:'selling'}],
      sourceMessage: reason,
      costPrice: 10,
      stock: 2,
      offShelfRecords: [],
    };
    await page.route('**/api/admin/slabs', (route) => route.fulfill({ json: { code: 0, data: [record] } }));
    await page.route('**/api/admin/slabs/99601', (route) => route.fulfill({ json: { code: 0, data: record } }));
    await page.reload();
    const main = page.getByRole('main');
    await expect(main.getByText(sourceLabel('selling'),{exact:true})).toHaveCount(0);
    await expect(main.locator('.source-unavailable-overlay')).toHaveCount(0);
    await expect(main.locator('.table-actions').getByText('编辑',{exact:true})).toHaveCount(0);
    await main.locator('.table-actions').getByText('详情',{exact:true}).click();
    await expect(page.locator('.t-drawer--open')).toContainText('大板详情');
  });
}

test('大板操作日志只保留供应链上架入仓筛选并显示入仓详情', async ({ page }) => {
  await setup(page, 'warehouse');
  await page.addInitScript(() => {
    const user = JSON.parse(localStorage.getItem('zdm-admin-user')!);
    user.permissions.push('admin.slab-management.operation-log.view');
    localStorage.setItem('zdm-admin-user', JSON.stringify(user));
  });
  const summary = '供应链已上架该商品，重新进入运营仓库';
  await page.route('**/api/admin/slabs/operation-logs?**', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: {
          records: [
            {
              id: 991,
              slabId: 99601,
              slabName: '协同大板',
              slabSerialNo: 'SLAB-COLLAB',
              operationType: 'REENTRY',
              operationSummary: summary,
              beforeStatus: null,
              afterStatus: 'warehouse',
              operationSource: 'SUPPLY_CHAIN',
              operatorName: '供应链操作人',
              operatedAt: '2026-10-09T11:45:00',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 10,
        },
      },
    }),
  );
  await page.reload();
  await expect(page.getByRole('main').getByText(sourceLabel('offShelf'), { exact: true })).toHaveCount(0);
  await page.getByRole('main').getByText('操作日志', { exact: true }).click();
  const drawer = page.locator('.t-drawer--open');
  await expect(drawer.locator('.operation-log-keyword-filter input')).toHaveAttribute(
    'placeholder',
    '请输入大板名称/ID/大板编号',
  );
  await drawer.getByPlaceholder('请选择操作类型').click();
  const options = page.locator('.t-select-option:visible');
  await expect(options.filter({ hasText: '供应链' })).toHaveText(['供应链上架']);
  await options.getByText('供应链上架', { exact: true }).click();
  const row = drawer.locator('tbody tr').filter({ hasText: '协同大板' });
  await expect(row).toContainText(summary);
  await row.getByText('详情', { exact: true }).click();
  const dialog = page.locator('.t-dialog:visible');
  await expect(dialog).toContainText(summary);
});

test('大板供应链上架入仓的列表和详情文案与成品现货一致', async ({ page }) => {
  await setup(page, 'warehouse');
  await page.addInitScript(() => {
    const user = JSON.parse(localStorage.getItem('zdm-admin-user')!);
    user.permissions.push('admin.slab-management.operation-log.view');
    localStorage.setItem('zdm-admin-user', JSON.stringify(user));
  });
  const expected = '供应链已上架，商品进入运营管理平台仓库';
  await page.route('**/api/admin/slabs/operation-logs?**', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: {
          records: [
            {
              id: 991,
              slabId: 99601,
              slabName: '协同大板',
              slabSerialNo: 'SLAB-COLLAB',
              operationType: 'SOURCE_SHELF',
              operationSummary: expected,
              beforeStatus: null,
              afterStatus: 'warehouse',
              operationSource: 'SUPPLY_CHAIN',
              operatorName: '供应链操作人',
              operatedAt: '2026-10-09T11:44:00',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 10,
        },
      },
    }),
  );
  await page.reload();
  await expect(page.getByRole('main').locator('.source-unavailable-overlay')).toHaveCount(0);
  await page.getByRole('main').getByText('操作日志', { exact: true }).click();
  await expect(page.locator('.t-drawer--open .operation-log-keyword-filter input')).toHaveAttribute(
    'placeholder',
    '请输入大板名称/ID/大板编号',
  );
  const row = page.locator('.t-drawer--open tbody tr').filter({ hasText: '协同大板' });
  await expect(row).toContainText(expected);
  await row.getByText('详情', { exact: true }).click();
  await expect(page.locator('.t-dialog:visible')).toContainText(expected);
});

for (const status of ['selling', 'warehouse']) {
  test('历史运营删除标记不影响供应链当前状态 ' + status, async ({page}) => {
    await setup(page, status);
    await page.route('**/api/admin/slabs', route => route.fulfill({json:{code:0,data:[{
      id:99601, name:'历史运营删除大板', serialNo:'SLAB-COLLAB', status, sourceStatus:status, stock:1, operationsDeleted:true,
    }]}}));
    await page.reload();
    const main = page.getByRole('main');
    await expect(main.getByText('历史运营删除大板', {exact:true})).toHaveCount(status === 'selling' ? 1 : 0);
    await expect(main.getByText(/^(放回仓库|删除|彻底删除|上架|编辑)$/)).toHaveCount(0);
  });
}
