import { productWarehouseUrl } from './product-test-navigation';
import { checkPriceTierLogs } from './price-tier-logs';
import { expect, test, type Page } from '@playwright/test';
import type { SlabPayload, SlabPrice, SlabRecord } from '../../src/services/slabs';
import type { SlabMarkupConfigurationRecord } from '../../src/services/slabMarkupConfigurations';
import { installAdminApiMocks } from './admin-api-mocks';

async function setup(
  page: Page,
  configurationStatus?: 'enabled' | 'disabled',
  savedPrices: SlabPrice[] = [],
  levelEnabled = true,
) {
  await installAdminApiMocks(page);
  await page.addInitScript(() => {
    localStorage.setItem('zdm-admin-token', 'dev-token');
    localStorage.setItem(
      'zdm-admin-user',
      JSON.stringify({
        id: 1,
        clientCode: 'supply-chain',
        name: '大板价格测试',
        roles: ['SUPER_ADMIN'],
        permissions: ['all'],
        dataPermission: 'all',
      }),
    );
  });
  const state = {
    product: {
      id: 99601,
      name: '四级价格大板',
      serialNo: 'SLAB-PRICE',
      status: 'warehouse',
      sourceStatus: 'selling',
      stock: 1,
      costPrice: 1000,
      guidePrice: 2000,
      guidePriceCoefficient: 2,
      markupPrices: savedPrices,
    } as SlabRecord,
    configurations: configurationStatus
      ? ([
          {
            id: 84,
            storeLevelId: 4,
            name: '4级合伙人',
            priceCoefficient: 1.4,
            status: configurationStatus,
            sortOrder: 1,
          },
        ] as SlabMarkupConfigurationRecord[])
      : [],
    saves: [] as SlabPayload[],
  };
  await page.route('**/api/admin/slabs/pricing', (route) => route.fulfill({ json: { code: 0, data: [state.product] } }));
  await page.route('**/api/admin/slabs/form-options', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: {
          textures: [],
          colorCategories: [],
          grades: [],
          varieties: [],
          origins: [],
          storeLevels: levelEnabled ? [{ id: 4, label: '4级合伙人', status: 'enabled' }] : [],
        },
      },
    }),
  );
  await page.route('**/api/admin/slab-markup-configurations/options', (route) =>
    route.fulfill({ json: { code: 0, data: state.configurations } }),
  );
  await page.route('**/api/admin/slabs/pricing/99601', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { code: 0, data: state.product } });
    const payload = route.request().postDataJSON() as SlabPayload;
    state.saves.push(payload);
    return route.fulfill({ json: { code: 0, data: { ...state.product, ...payload } } });
  });
  await page.goto('/supply-chain/slab-pricing');
  await expect(page.getByRole('main').getByText('四级价格大板', { exact: true })).toBeVisible();
  return state;
}

function sheet(page: Page) {
  const board = page.locator('.sheet-board');
  const row = board.getByRole('row', { name: /四级价格大板/ });
  return {
    board, row,
    guide: row.getByLabel('99601 指导价，金额'),
    guideRate: row.getByLabel('99601 指导价，系数'),
    guideSource: row.locator('[data-price="guide"] .price-source-badge'),
    rate: row.getByLabel('99601 4级合伙人，系数'),
    amount: row.getByLabel('99601 4级合伙人，门店拿货价'),
    levelSource: row.locator('[data-price="level_4"] .price-source-badge'),
    save: board.getByRole('button', { name: '保存', exact: true }),
  };
}

for (const canViewPrice of [true, false]) {
  test(`supply-chain warehouse slab price is ${canViewPrice ? 'read-only when granted' : 'hidden without permission'}`, async ({
    page,
  }) => {
    await installAdminApiMocks(page);
    await page.addInitScript(
      ({ canViewPrice }) => {
        localStorage.setItem('zdm-admin-token', 'dev-token');
        localStorage.setItem(
          'zdm-admin-user',
          JSON.stringify({
            id: 2,
            clientCode: 'supply-chain',
            name: '大板价格权限测试',
            roles: ['OPERATOR'],
            permissions: [
              'supply-chain.slab-management.warehouse.view',
              'supply-chain.slab-management.warehouse.edit',
              'supply-chain.slab-management.warehouse.shelf',
              'supply-chain.slab-management.warehouse.delete',
              ...(canViewPrice ? ['supply-chain.slab-management.warehouse.price'] : []),
            ],
            dataPermission: 'all',
          }),
        );
      },
      { canViewPrice },
    );
    const product = {
      id: 99601,
      name: '供应链已下架大板',
      serialNo: 'SLAB-COST',
      status: 'warehouse',
      sourceStatus: 'warehouse',
      stock: 1,
      costPrice: 100,
      guidePrice: 200,
      markupPrices: [],
    };
    await page.route('**/api/admin/slabs', (route) => route.fulfill({ json: { code: 0, data: [product] } }));
    await page.route('**/api/admin/slabs/form-options', (route) =>
      route.fulfill({
        json: {
          code: 0,
          data: {
            textures: [],
            colorCategories: [],
            grades: [],
            varieties: [],
            origins: [],
            storeLevels: [],
          },
        },
      }),
    );
    await page.goto(productWarehouseUrl('/supply-chain/slab-management'));
    const main = page.getByRole('main');
    await expect(main.locator('.table-actions .t-link')).toHaveText(['上架', '编辑', '删除']);
    await expect(main.locator('.table-actions').getByText('价格', { exact: true })).toHaveCount(0);
  });
}

for (const status of ['enabled', 'disabled', undefined] as const) {
  test(`缺失四级价格不预计算，允许手动填写并保留配置切换：${status ?? 'unconfigured'}`, async ({ page }) => {
    const state = await setup(page, status);
    const { row, rate, amount, levelSource, save } = sheet(page);
    await expect(row.locator('.cost-value')).toHaveText('1,000.00');
    await expect(rate).toBeEmpty();
    await expect(amount).toBeEmpty();
    await expect(levelSource).toHaveText('手');
    await levelSource.click();
    const confirm = page.locator('.t-dialog:visible');
    if (!status) {
      await expect(page.getByText('暂无有效价格配置，无法切换为跟随配置', { exact: true })).toBeVisible();
      await expect(rate).toBeEmpty();
    } else {
      await expect(confirm).toContainText('是否更改价格跟随价格配置浮动？');
      await confirm.getByRole('button', { name: '确认更改价格浮动方式' }).click();
      await expect(rate).toHaveText('1.40');
      await expect(amount).toHaveText('1,400.00');
      await expect(levelSource).toHaveText('跟');
      await levelSource.click();
      await expect(confirm).toContainText('是否切换为手工价格？');
      await confirm.getByRole('button', { name: /确认/ }).click();
      await expect(levelSource).toHaveText('手');
    }
    await expect(confirm).toHaveCount(0);
    const height = await row.evaluate(el => el.getBoundingClientRect().height);
    await rate.fill('0');
    await rate.blur();
    await save.click();
    await expect(row).toContainText('价格系数必须大于0');
    await expect(rate).toHaveAttribute('aria-invalid', 'true');
    expect(state.saves).toHaveLength(0);
    await rate.fill('1.60');
    await rate.blur();
    await expect(amount).toHaveText('1,600.00');
    await expect(levelSource).toHaveText('手');
    await expect(rate).toHaveAttribute('aria-invalid', 'false');
    expect(await row.evaluate(el => el.getBoundingClientRect().height)).toBe(height);
    await save.click();
    await expect.poll(() => state.saves.length).toBe(1);
    expect(state.saves[0]).toEqual({
      costPrice: 1000,
      markupPrices: [{ storeLevelId: 4, priceCoefficient: 1.6, costPrice: 1000, price: 1600, priceSource: 'manual' }],
    });
  });
}

for (const source of ['auto', 'manual'] as const) {
  test(`已有四级 ${source} 价格在配置停用后仍按保存值回显`, async ({ page }) => {
    const state = await setup(page, 'disabled', [{
      storeLevelId: 4, storeLevelName: '4级合伙人', priceCoefficient: 1.6,
      costPrice: 1000, price: 1600, priceSource: source,
      sourceConfigurationId: source === 'auto' ? 84 : undefined,
    }]);
    const { rate, amount, levelSource } = sheet(page);
    await expect(rate).toHaveText('1.60');
    await expect(amount).toHaveText('1,600.00');
    await amount.focus();
    await amount.blur();
    await expect(levelSource).toHaveAccessibleName(
      source === 'auto' ? '跟随配置，点击切换手工价格' : '手工价格，点击切换跟随配置',
    );
    expect(state.saves).toHaveLength(0);
  });
}

test('无成本大板不开放旧编辑器，零成本仍可按系数保存零价', async ({ page }) => {
  const state = await setup(page, 'enabled');
  Object.assign(state.product, { sourceStatus: 'warehouse', costPrice: null, guidePrice: null, guidePriceCoefficient: 2 });
  await page.reload();
  const { row, guideRate, guide, rate, amount, save } = sheet(page);
  await expect(row.locator('.cost-missing')).toHaveText('未填写');
  await expect(row.getByText('定价', { exact: true })).toHaveCount(0);
  await expect(row.locator('[contenteditable="plaintext-only"], input:not([type="checkbox"])')).toHaveCount(0);
  for (const field of [guideRate, guide, rate, amount]) await expect(field).toHaveAttribute('aria-readonly', 'true');
  expect(state.saves).toHaveLength(0);
  state.product.costPrice = 0;
  await page.reload();
  await expect(row.locator('.cost-value')).toHaveText('0.00');
  await guide.fill('0');
  await rate.fill('1.4');
  await rate.blur();
  await expect(amount).toHaveText('0.00');
  await save.click();
  await expect.poll(() => state.saves.length).toBe(1);
  expect(state.saves[0]).toEqual({
    costPrice: 0, guidePrice: 0, guidePriceCoefficient: 0, guidePriceSource: 'manual',
    markupPrices: [{ storeLevelId: 4, costPrice: 0, price: 0, priceCoefficient: 1.4, priceSource: 'manual' }],
  });
});

test('刷新配置和价格，已保存的零成本零售价正常回显', async ({ page }) => {
  const state = await setup(page, 'enabled');
  state.configurations = [];
  state.product.costPrice = 0;
  state.product.guidePrice = 0;
  state.product.markupPrices = [{
    storeLevelId: 4, storeLevelName: '4级合伙人', priceCoefficient: 1.4, costPrice: 0, price: 0, priceSource: 'manual',
  }];
  await page.reload();
  const { row, guide, amount, rate, levelSource } = sheet(page);
  for (const cell of [row.locator('.cost-value'), guide, amount]) await expect(cell).toHaveText('0.00');
  await expect(rate).toHaveText('1.40');
  await levelSource.click();
  await expect(page.getByText('暂无有效价格配置，无法切换为跟随配置', { exact: true })).toBeVisible();
  expect(state.saves).toHaveLength(0);
});

test('恢复跟随需确认，确认后按当前启用系数计算并保存自动来源', async ({ page }) => {
  const state = await setup(page, 'enabled', [{
    storeLevelId: 4, storeLevelName: '4级合伙人', priceCoefficient: 1.6, costPrice: 1000, price: 1600, priceSource: 'manual',
  }]);
  const { levelSource, amount, rate, save } = sheet(page);
  await levelSource.click();
  const dialog = page.locator('.t-dialog:visible');
  await expect(dialog).toContainText('是否更改价格跟随价格配置浮动？');
  await expect(amount).toHaveText('1,600.00');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(amount).toHaveText('1,600.00');
  await expect(levelSource).toHaveText('手');
  await levelSource.click();
  await dialog.getByRole('button', { name: '确认更改价格浮动方式', exact: true }).click();
  await expect(rate).toHaveText('1.40');
  await expect(amount).toHaveText('1,400.00');
  await expect(levelSource).toHaveText('跟');
  await save.click();
  await expect.poll(() => state.saves.length).toBe(1);
  expect(state.saves[0]).toEqual({
    costPrice: 1000, markupPrices: [{
      costPrice: 1000, storeLevelId: 4, priceCoefficient: 1.4, price: 1400, priceSource: 'auto', sourceConfigurationId: 84,
    }],
  });
});

test('停用门店级别不展示历史价格且保存不提交停用级别', async ({ page }) => {
  const state = await setup(page, 'enabled', [{
    storeLevelId: 4, priceCoefficient: 1.4, costPrice: 1000, price: 1400, priceSource: 'auto', sourceConfigurationId: 84,
  }], false);
  const { board, row, guide, save } = sheet(page);
  await expect(board).not.toContainText('4级合伙人');
  await expect(row.locator('[data-price^="level_"]')).toHaveCount(0);
  await guide.fill('2100');
  await save.click();
  await expect.poll(() => state.saves.length).toBe(1);
  expect(state.saves[0]).toEqual({ costPrice: 1000, guidePrice: 2100, guidePriceCoefficient: 2.1, guidePriceSource: 'manual' });
});

test('历史大板指导价保留手工价，确认恢复跟随后重新计算并保存，再改金额转为手工', async ({ page }) => {
  const state = await setup(page, 'enabled', [], false);
  Object.assign(state.product, { costPrice: 450, guidePriceCoefficient: 6, guidePrice: 2700, guidePriceSource: 'manual' });
  await page.route('**/api/admin/slab-guide-price-setting', route =>
    route.fulfill({ json: { code: 0, data: { priceCoefficient: 2 } } }),
  );
  await page.reload();
  const { guide, guideRate, guideSource, save } = sheet(page);
  await expect(guideRate).toHaveText('6.00');
  await expect(guide).toHaveText('2,700.00');
  await expect(guideSource).toHaveText('手');
  await guideSource.click();
  await page.locator('.t-dialog:visible').getByRole('button', { name: /确认/ }).click();
  await expect(guide).toHaveText('900.00');
  await expect(guideRate).toHaveText('2.00');
  await save.click();
  await expect.poll(() => state.saves.length).toBe(1);
  expect(state.saves[0]).toMatchObject({ guidePriceSource: 'auto', guidePriceCoefficient: 2, guidePrice: 900 });
  Object.assign(state.product, state.saves[0]);
  await page.reload();
  await expect(guideSource).toHaveText('跟');
  await guide.fill('1350');
  await guide.blur();
  await expect(guideRate).toHaveText('3.00');
  await expect(guideSource).toHaveText('手');
  await save.click();
  await expect.poll(() => state.saves.length).toBe(2);
  expect(state.saves[1]).toMatchObject({ guidePriceSource: 'manual', guidePriceCoefficient: 3, guidePrice: 1350 });
});

test('手填金额优先于反算系数，改另一栏及刷新后不覆盖', async ({ page }) => {
  const state = await setup(page, 'enabled', [{
    storeLevelId: 4, storeLevelName: '4级合伙人', priceSource: 'manual',
    costPrice: 1300, price: 1560, priceCoefficient: 1.2,
  }]);
  state.product.costPrice = 1300;
  await page.reload();
  const { row, guideRate, guide, rate, amount, save } = sheet(page);
  for (const cell of [guide, amount]) {
    await cell.fill('1500');
    await cell.blur();
  }
  await expect(guideRate).toHaveText('1.15');
  await expect(rate).toHaveText('1.15');
  await expect(row).not.toContainText('约');
  await save.click();
  await expect.poll(() => state.saves.length).toBe(1);
  expect(state.saves[0]).toMatchObject({
    guidePrice: 1500, guidePriceCoefficient: 1.15, guidePriceSource: 'manual',
    markupPrices: [{ price: 1500, priceCoefficient: 1.15, priceSource: 'manual' }],
  });
  Object.assign(state.product, state.saves[0]);
  await page.reload();
  for (const cell of [guide, amount]) await expect(cell).toHaveText('1,500.00');
  await expect(guideRate).toHaveText('1.15');
  await expect(rate).toHaveText('1.15');
  await expect(row).not.toContainText('约');
  await rate.fill('1.20');
  await rate.fill('1.15');
  await rate.blur();
  await expect(amount).toHaveText('1,495.00');
  await expect(guide).toHaveText('1,500.00');
  await save.click();
  await expect.poll(() => state.saves.length).toBe(2);
  expect(state.saves[1]).not.toHaveProperty('guidePrice');
  expect(state.saves[1].markupPrices).toEqual([expect.objectContaining({ price: 1495, priceCoefficient: 1.15 })]);
});

test('大板指导价和门店级别价反算系数舍入为零时仍显示保存的手填金额', async ({ page }) => {
  const state = await setup(page, 'enabled');
  Object.assign(state.product, { costPrice: 2000, guidePriceCoefficient: 3, guidePrice: 6000 });
  await page.reload();
  const { row, board, guideRate, guide, rate, amount, save } = sheet(page);
  await guide.fill('2');
  await guide.blur();
  await save.click();
  await expect.poll(() => state.saves.length).toBe(1);
  expect(state.saves[0]).toEqual({ costPrice: 2000, guidePrice: 2, guidePriceCoefficient: 0, guidePriceSource: 'manual' });
  // 批量统一金额按原金额提交，服务端按各片成本计算系数。
  const batches: unknown[] = [];
  await page.route('**/api/admin/slabs/pricing/99601/batch', route => {
    batches.push(route.request().postDataJSON());
    Object.assign(state.product, state.saves[0], {
      markupPrices: [{ storeLevelId: 4, costPrice: 2000, price: 2, priceCoefficient: 0, priceSource: 'manual' }],
    });
    return route.fulfill({ json: { code: 0, data: state.product } });
  });
  await board.locator('thead .t-checkbox__input').first().click();
  await board.getByRole('button', { name: /批量定价/ }).click();
  const dialog = page.locator('.t-dialog:visible').filter({ hasText: '批量定价' });
  await dialog.getByPlaceholder('请输入指导价金额').fill('2');
  await dialog.getByPlaceholder('请输入4级合伙人合作价金额').fill('2');
  await dialog.getByRole('button', { name: '确认批量保存价格' }).click();
  await expect(page.getByText('批量定价成功', { exact: true })).toBeVisible();
  expect(batches).toEqual([{ cost: 2000, mode: 'amount', guide: 2, levels: { 4: 2 } }]);
  await page.reload();
  for (const cell of [guide, amount]) await expect(cell).toHaveText('2.00');
  await expect(guideRate).toHaveText('0.00');
  await expect(rate).toHaveText('0.00');
  await expect(row).not.toContainText('约');
});

test('大板价格与系数删除末位后可继续输入小数', async ({ page }) => {
  await setup(page, 'enabled');
  const { guideRate, guide, rate, amount } = sheet(page);
  // Playwright sends VK_DELETE (46) even for Shift+NumpadDecimal. Use Num Lock's VK_DECIMAL for Chromium.
  const keyboard = await page.context().newCDPSession(page);
  const decimal = { code: 'NumpadDecimal', key: '.', windowsVirtualKeyCode: 110, location: 3, isKeypad: true };
  for (const cell of [guideRate, guide, rate, amount]) {
    for (const key of ['.', 'NumpadDecimal']) {
      await cell.fill('52');
      await cell.press('End');
      await cell.press('Backspace');
      await expect(cell).toHaveText('5');
      if (key === '.') await cell.press(key);
      else {
        await keyboard.send('Input.dispatchKeyEvent', { ...decimal, type: 'keyDown', text: '.' });
        await keyboard.send('Input.dispatchKeyEvent', { ...decimal, type: 'keyUp' });
      }
      await expect(cell, key).toHaveText('5.');
      await cell.press('2');
      await expect(cell).toHaveText('5.2');
      await cell.blur();
      await expect(cell).toHaveText('5.20');
      await cell.fill('0.50');
      await cell.press('End');
      await cell.press('1');
      await expect(cell).toHaveText('0.50');
    }
  }
  await keyboard.detach();
});

test('大板详情只读且无必填星号，回到表格仅提交修改的价格', async ({ page }) => {
  const state = await setup(page, 'enabled');
  Object.assign(state.product, {
    varietyId: 11,
    varietyName: '只读品种',
    originId: 21,
    originName: '只读产地',
    textureId: 31,
    colorId: 41,
    gradeId: 51,
    supplierName: '只读供应商',
    serialNo: 'READONLY-SLAB',
    blockNo: 'HL-008',
    lengthMm: 2000,
    widthMm: 1800,
    thicknessMm: 10,
    toleranceMm: 0,
    corner1LengthMm: 0,
    corner1WidthMm: 10,
  });
  await page.route('**/api/admin/slabs/form-options', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: {
          textures: [{ id: 31, label: '只读纹理', status: 'enabled' }],
          colorCategories: [
            {
              id: 40,
              label: '只读色系分组',
              status: 'enabled',
              children: [{ id: 41, label: '只读色系', status: 'enabled' }],
            },
          ],
          grades: [{ id: 51, label: 'A', description: '只读等级', status: 'enabled' }],
          varieties: [{ id: 11, label: '只读品种', status: 'enabled' }],
          origins: [{ id: 21, label: '只读产地', status: 'enabled' }],
          storeLevels: [{ id: 4, label: '4级合伙人', status: 'enabled' }],
        },
      },
    }),
  );
  await page.reload();
  const { board, rate, amount, save } = sheet(page);
  await board.getByLabel('查看商品详情 99601').click();
  const drawer = page.locator('.t-drawer--open');
  const base = drawer.locator('[data-group="basic"]');
  await expect(drawer.locator('input, select, textarea, [contenteditable="true"]')).toHaveCount(0);
  for (const text of ['只读品种', '只读产地', '只读纹理', '只读色系', 'A（只读等级）', '0 mm', '0 × 10 mm']) {
    await expect(base.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(drawer.locator('.size-summary')).toContainText('3.60 ㎡');
  await expect(drawer.getByText('*', { exact: true })).toHaveCount(0);
  await expect(drawer).not.toContainText(/库存|只读供应商|指导价|拿货价/);
  await expect(drawer.locator('[data-group="sales"]')).toContainText('HL-008');
  await expect(drawer.locator('.detail-ids')).toContainText('大板编号 READONLY-SLAB');
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(rate).toBeEditable();
  await rate.fill('1.60');
  await rate.blur();
  await expect(amount).toHaveText('1,600.00');
  await save.click();
  await expect.poll(() => state.saves.length).toBe(1);
  expect(state.saves[0]).toEqual({
    costPrice: 1000,
    markupPrices: [{ storeLevelId: 4, priceCoefficient: 1.6, costPrice: 1000, price: 1600, priceSource: 'manual' }],
  });
});

test('operations records a new tier by name and strikes only the removed price tier', async ({ page }) => {
  await installAdminApiMocks(page);
  await page.addInitScript(() => {
    localStorage.setItem('zdm-admin-token', 'dev-token');
    localStorage.setItem('zdm-admin-user', JSON.stringify({
      id:1, clientCode:'admin', name:'大板监督测试', roles:['SUPER_ADMIN'], permissions:['all'], dataPermission:'all',
    }));
  });
  await page.goto('/slab-management?tab=warehouse');
  await checkPriceTierLogs(page, 'slabs');
});

for (const [mode, label, suffix, amount] of [
  ['amount', '统一金额', '金额', 1500],
  ['coefficient', '统一系数', '系数', 1.20],
] as const) {
  test('两片不同成本大板批量定价，留空的指导价不提交 ' + label, async ({page}) => {
    const state = await setup(page, 'enabled');
    const rows = [state.product, {...state.product, id:99602, name:'第二片大板', costPrice:1200}];
    const saves: unknown[] = [];
    await page.route('**/api/admin/slabs/pricing', route => route.fulfill({json:{code:0, data:rows}}));
    await page.route('**/api/admin/slabs/pricing/*/batch', route => {
      saves.push([route.request().url().split('/').at(-2), route.request().postDataJSON()]);
      return route.fulfill({json:{code:0, data:true}});
    });
    await page.reload();
    const main = page.getByRole('main');
    await expect(main.getByText('第二片大板',{exact:true})).toBeVisible();
    await main.locator('thead .t-checkbox__input').first().click();
    await main.getByRole('button',{name:/批量定价/}).click();
    const dialog = page.locator('.t-dialog:visible').filter({hasText:'批量定价'});
    await dialog.getByText(label, {exact:true}).click();
    await dialog.getByPlaceholder('请输入4级合伙人合作价' + suffix).fill(String(amount));
    await dialog.getByRole('button',{name:'确认批量保存价格'}).click();
    await expect(page.getByText('批量定价成功',{exact:true})).toBeVisible();
    expect(saves).toEqual(rows.map(row => [String(row.id),{mode, cost:row.costPrice, levels:{4:amount}}]));
  });
}
