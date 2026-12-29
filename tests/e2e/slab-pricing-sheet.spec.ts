import { expect, test, type Page } from '@playwright/test';
import { pastePrice } from './price-paste';
import { expectProductDrawerAtWidthLimit } from './drawer-standard-assertions';
import { installAdminApiMocks } from './admin-api-mocks';
import type { SlabPrice, SlabRecord } from '../../src/services/slabs';

async function setup(page: Page, permissions = ['all'], count = 2) {
  await installAdminApiMocks(page);
  await page.addInitScript(grants => {
    localStorage.setItem('zdm-admin-token', 'dev-token');
    localStorage.setItem('zdm-admin-user', JSON.stringify({ id: 1, name: '大板定价员', clientCode: 'supply-chain',
      roles: ['OPERATOR'], permissions: grants, dataPermission: 'all' }));
  }, permissions);
  const ok = (data: unknown) => ({ json: { code: 0, data } });
  const levels = [{ id: 1, label: 'A级门店' }, { id: 2, label: 'B级门店' }];
  const saved: SlabPrice = { storeLevelId: 2, priceSource: 'auto', price: 2925, priceCoefficient: 1.5, costPrice: 1950 };
  const products = Array.from({ length: count }, (_, i) => ({
    id: 1101 + i, name: i === 1 ? '罗马洞石' : '白玉' + i, serialNo: 'LM-' + (277 + i), blockNo: 'BLOCK-901',
    status: 'warehouse', pricingStatus: i === 1 ? 'pending' : 'priced',
    lengthMm: 2820, widthMm: 1570, thicknessMm: 20, corner2LengthMm: 32, corner2WidthMm: 18,
    costPrice: 1950, guidePrice: i === 1 ? undefined : 3900, guidePriceSource: 'auto', guidePriceCoefficient: i === 1 ? undefined : 2,
    markupPrices: i === 1 ? [saved] : [saved, { ...saved, storeLevelId: 1 }],
  } as SlabRecord));
  const writes: { id: number; body: Partial<SlabRecord> }[] = [];
  await page.route('**/api/admin/slabs/pricing', route => route.fulfill(ok(products)));
  await page.route('**/api/admin/slabs/form-options', route => route.fulfill(ok({
    storeLevels: levels, varieties: [], origins: [], colors: [], colorCategories: [], grades: [], textures: [],
  })));
  await page.route('**/api/admin/slab-markup-configurations/options', route =>
    route.fulfill(ok([{ id: 11, storeLevelId: 1, priceCoefficient: 1.3 }])));
  await page.route('**/api/admin/slabs/pricing/*', route => {
    const id = Number(route.request().url().split('/').at(-1));
    const product = products.find(item => item.id === id)!;
    if (route.request().method() === 'GET') return route.fulfill(ok(product));
    const body = route.request().postDataJSON();
    writes.push({ id, body });
    if (id === 1101 && writes.filter(write => write.id === id).length === 1) {
      return route.fulfill({ status: 400, json: { code: 400, message: '该大板保存失败' } });
    }
    const prices = new Map(product.markupPrices?.map(item => [item.storeLevelId, item]));
    for (const item of body.markupPrices ?? []) prices.set(item.storeLevelId, item);
    Object.assign(product, body, { markupPrices: [...prices.values()] });
    return route.fulfill(ok(product));
  });
  await page.goto('/supply-chain/slab-pricing');
  await expect(page.getByText('全部大板 ' + count, { exact: true })).toBeVisible();
  return writes;
}

test('大板合作价拒绝零系数粘贴并保持跟随，合法粘贴才切换为手工', async ({ page }) => {
  const writes = await setup(page);
  const board = page.locator('.sheet-board');
  const rate = board.getByLabel('1102 B级门店，系数');
  const amount = board.getByLabel('1102 B级门店，门店拿货价');
  const source = rate.locator('..').getByRole('button');
  await rate.focus();
  for (const text of ['　', '0 . 00', '1 000', '1.234']) {
    expect(await pastePrice(rate, text)).toBe(true);
    await expect(source).toHaveText('跟');
    await expect(amount).toHaveText('2,925.00');
    await expect(board.locator('.unsaved')).toBeEmpty();
  }
  expect(await pastePrice(rate, '1　. 4')).toBe(true);
  await expect(source).toHaveText('手');
  await expect(amount).toHaveText('2,730.00');
  expect(writes).toEqual([]);
});

test('按大板编号检索，缺价筛选和商品详情保留草稿，部分失败只重试未保存大板', async ({ page }) => {
  const writes = await setup(page);
  const board = page.locator('.sheet-board');
  const rows = board.locator('tbody tr');
  const query = board.getByPlaceholder('请输入大板名称/ID/大板编号');
  await query.fill('BLOCK-901');
  await expect(board.getByText('全部大板 0')).toBeVisible();
  for (const text of ['lm-278', '罗马', '1102']) {
    await query.fill(text);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText('2820 × 1570 × 20 mm · 4.43 ㎡');
  }
  await query.clear();
  await board.getByText('缺价大板 1').click();
  const amount = board.getByLabel('1102 A级门店，门店拿货价');
  await amount.fill('2730');
  await amount.press('Tab');
  await expect(board.locator('[data-row="0"][data-field="4"]')).toBeFocused();
  await expect(board.locator('[data-row="0"][data-field="2"]')).toHaveText('1.40');
  await board.getByLabel('查看商品详情 1102').click();
  const drawer = page.locator('.t-drawer--open');
  await expect(drawer).toContainText('商品详情');
  await expect(drawer).toContainText('大板编号 LM-278');
  await expect(drawer.locator('.size-summary')).toContainText('4.43 ㎡');
  await expect(drawer.locator('[data-group="basic"]')).toContainText('扣角2');
  await expect(drawer.locator('[data-group="basic"]')).toContainText('32 × 18 mm');
  await expect(drawer.locator('[data-group="sales"]')).toContainText('BLOCK-901');
  await expect(drawer).not.toContainText(/规格|拿货价|库存|指导价|供应商/);
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await board.getByText('全部大板 2').click();
  await board.getByRole('button', { name: '全屏显示' }).click();
  await expect(board).toHaveClass(/expanded/);
  const header = board.locator('.t-table__affixed-header-elm');
  await expect(header).toContainText('操作');
  await expect(header).toHaveCSS('border-inline-end-width', '0px');
  await query.fill('1101');
  await board.getByLabel('1101 指导价，金额').fill('4095');
  await query.clear();
  await page.keyboard.press('Escape');
  await expect(board).not.toHaveClass(/expanded/);
  const save = board.getByRole('button', { name: '保存', exact: true });
  await save.click();
  await expect(board.locator('.unsaved')).toHaveText('1 片大板未保存');
  await expect(board.getByText('缺价大板 0')).toBeVisible();
  expect(writes).toEqual([
    { id: 1102, body: { costPrice: 1950, markupPrices: [
      { costPrice: 1950, storeLevelId: 1, price: 2730, priceCoefficient: 1.4, priceSource: 'manual' },
    ] } },
    { id: 1101, body: { costPrice: 1950, guidePrice: 4095, guidePriceCoefficient: 2.1, guidePriceSource: 'manual' } },
  ]);
  await save.click();
  await expect(board.locator('.unsaved')).toBeEmpty();
  expect(writes.map(write => write.id)).toEqual([1102, 1101, 1101]);
});

test('成本价单列只读，指导价和门店价按系数、金额、来源排列，允许单独保存指导价', async ({ page }) => {
  const writes = await setup(page);
  const board = page.locator('.sheet-board');
  await expect(board.locator('thead th').filter({ hasText: /^(成本价|指导价|A级门店|B级门店)$/ }))
    .toHaveText(['成本价', '指导价', 'A级门店', 'B级门店']);
  const row = board.getByRole('row', { name: /罗马洞石/ });
  const cost = row.getByRole('cell', { name: '1,950.00', exact: true });
  await expect(cost).toHaveCount(1);
  await expect(cost.locator('input, button, [contenteditable]')).toHaveCount(0);
  await expect(row).not.toContainText(/成[：:]|指[：:]/);
  const group = row.locator('[data-price="guide"]');
  const rate = group.getByLabel('1102 指导价，系数');
  const amount = group.getByLabel('1102 指导价，金额');
  await expect(group.getByRole('textbox')).toHaveCount(2);
  await expect(group.getByRole('button')).toHaveText('手');
  await rate.fill('2.10');
  await rate.press('Tab');
  await expect(amount).toBeFocused();
  await expect(amount).toHaveText('4095.00');
  await amount.fill('4290');
  await amount.press('Tab');
  await expect(row.getByLabel('1102 A级门店，系数')).toBeFocused();
  await expect(rate).toHaveText('2.20');
  await expect(amount).toHaveText('4,290.00');
  await board.getByRole('button', { name: '保存', exact: true }).click();
  await expect(board.locator('.unsaved')).toBeEmpty();
  expect(writes).toEqual([{ id: 1102, body: {
    costPrice: 1950, guidePriceCoefficient: 2.2, guidePrice: 4290, guidePriceSource: 'manual',
  } }]);
  await expect(board.getByText('缺价大板 1')).toBeVisible();
  await page.reload();
  await expect(rate).toHaveText('2.20');
  await expect(amount).toHaveText('4,290.00');
});

test('可定价大板的名称和商品 ID 只展示信息，悬浮或点击均不打开编辑页', async ({ page }) => {
  const writes = await setup(page);
  const board = page.locator('.sheet-board');
  const product = board.locator('[data-product="1102"]');
  const id = product.getByText('商品ID 1102', { exact: true });
  await expect(board.getByLabel('1102 指导价，金额')).toBeEditable();
  for (const field of [product.getByText('罗马洞石', { exact: true }), id]) {
    await field.hover();
    await expect(product.locator('a, button, [role="button"], [tabindex]')).toHaveCount(0);
    await expect(board.getByText('定价', { exact: true })).toHaveCount(0);
    await field.click();
    await expect(board).toBeVisible();
    await expect(page.locator('.slab-publish-page, .t-drawer--open')).toHaveCount(0);
  }
  await board.getByLabel('查看商品详情 1102').click();
  const detail = page.locator('.t-drawer--open');
  await expect(detail).toContainText('罗马洞石');
  await expect(detail.locator('[data-group="basic"] .field-label').first()).toHaveCSS('white-space', 'nowrap');
  await expect(detail.locator('[data-group="sales"] .field-value')).toHaveCSS('white-space', 'nowrap');
  await page.setViewportSize({ width: 640, height: 800 });
  await expectProductDrawerAtWidthLimit(detail.locator('.t-drawer__content-wrapper'));
  const basicRows = detail.locator('[data-group="basic"] tr');
  await expect(basicRows).toHaveCount(4);
  await expect(basicRows.first().locator('.field-label')).toHaveText(['品种', '产地']);
  await expect(basicRows.last().locator('.field-value')).toHaveText('32 × 18 mm');
  await page.mouse.click(20, 280);
  await expect(detail).toHaveCount(0);
  expect(writes).toHaveLength(0);
});

test('缺少指导价时只提交已填门店级别，不重写原有跟随价', async ({ page }) => {
  const writes = await setup(page);
  const board = page.locator('.sheet-board');
  const rate = board.getByLabel('1102 A级门店，系数');
  await rate.fill('1.40');
  await rate.blur();
  await expect(board.getByLabel('1102 A级门店，门店拿货价')).toHaveText('2,730.00');
  await board.getByRole('button', { name: '保存', exact: true }).click();
  await expect(board.locator('.unsaved')).toBeEmpty();
  expect(writes).toHaveLength(1);
  expect(writes[0].body).not.toHaveProperty('guidePrice');
  expect(writes[0].body).not.toHaveProperty('guidePriceCoefficient');
  expect(writes[0].body).not.toHaveProperty('guidePriceSource');
  expect(writes[0].body.markupPrices).toEqual([
    { costPrice: 1950, storeLevelId: 1, price: 2730, priceCoefficient: 1.4, priceSource: 'manual' },
  ]);
});

test('同一范围同时具有查看和定价权限才能修改，批量权限独立', async ({ page }) => {
  await setup(page, ['pending.view', 'priced.view', 'pending.price'].map(grant => 'supply-chain.slab-pricing.' + grant));
  const rows = page.locator('.sheet-board tbody tr');
  for (const label of ['指导价，系数', '指导价，金额']) {
    await expect(rows.first().getByLabel(label)).toHaveAttribute('aria-readonly', 'false');
    await expect(rows.last().getByLabel(label)).toHaveAttribute('aria-readonly', 'true');
  }
  await expect(rows.last().locator('.price-source-badge').first()).toBeDisabled();
  await expect(rows.last().getByText('定价', { exact: true })).toHaveCount(0);
  await expect(page.locator('.sheet-board .t-checkbox')).toHaveCount(0);
});

test('跨页录入再返回原单元格保留草稿，留空恢复原价', async ({ page }) => {
  const writes = await setup(page, ['all'], 11);
  const last = page.locator('[data-row="9"][data-field="1"]');
  const next = page.locator('[data-row="10"][data-field="1"]');
  await last.fill('4800');
  await last.press('Enter');
  await expect(next).toBeFocused();
  await next.press('Shift+Enter');
  await expect(last).toBeFocused();
  await expect(last).toHaveText('4800.00');
  await last.fill('');
  await last.blur();
  await expect(page.locator('.sheet-board .unsaved')).toBeEmpty();
  expect(writes).toHaveLength(0);
});

test('大板定价工具栏各宽度搜索、筛选和操作不重叠', async ({ page }) => {
  await setup(page);
  const toolbar = page.locator('.sheet-board .zdm-admin-list-toolbar');
  for (const width of [1745, 1366, 1024, 992, 991, 768, 619, 375]) {
    await page.setViewportSize({ width, height: 858 });
    const controls = [toolbar.locator('input').first(), toolbar.getByText(/全部大板/), toolbar.getByText(/缺价大板/),
      toolbar.getByRole('button', { name: '保存', exact: true }), toolbar.getByRole('button', { name: '全屏显示' })];
    for (const control of controls) await expect(control).toBeVisible();
    const rects = await Promise.all(controls.map(control => control.boundingBox()));
    for (const [index, a] of rects.entries()) {
      expect(a!.width).toBeGreaterThan(0);
      for (const b of rects.slice(index + 1)) {
        expect(a!.x + a!.width <= b!.x + 1 || b!.x + b!.width <= a!.x + 1 ||
          a!.y + a!.height <= b!.y + 1 || b!.y + b!.height <= a!.y + 1).toBe(true);
      }
    }
  }
});
