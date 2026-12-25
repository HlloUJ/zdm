import { test, expect, type Page } from '@playwright/test';
import { installAdminApiMocks as finished } from './admin-api-mocks';
import { installAdminApiMocks as accessory } from './accessory-api-mocks';

for (const kind of ['finished', 'accessory'] as const) {
  const module = kind === 'finished' ? 'finished-stock' : 'accessory';
  const path = '/supply-chain/' + module + '-pricing';
  const prefix = 'supply-chain.' + module + '-pricing.';
  const api = '**/api/admin/' + kind + '-products/';
  async function open(page: Page, permissions = ['all'], missingCost = false) {
    await page.addInitScript(grants => {
      localStorage.setItem('zdm-admin-token', 'dev-token');
      localStorage.setItem('zdm-admin-user', JSON.stringify({ id: 1, name: '定价员', clientCode: 'supply-chain',
        roles: ['OPERATOR'], permissions: grants, dataPermission: 'all' }));
    }, permissions);
    await (kind === 'finished' ? finished : accessory)(page);
    const ok = (data: unknown) => ({ json: { code: 0, data } });
    const level = { id: 1, name: '一级价格', sortOrder: 1 };
    const products = [11, 12].map(id => ({
      id, name: '商品' + id, status: 'warehouse', pricingStatus: id === 11 ? 'priced' : 'pending',
      createdAt: '2026-11-' + id, specRevision: 6, categoryId: 5, templateVersionId: 1, templateRevision: 0,
      attributes: [{ attributeId: 3, attributeName: '石材品种', value: '大理石' }],
      attributeTemplateSnapshot: [
        { attributeId: 3, attributeRole: 'product', name: '石材品种', skuFlag: false },
        { attributeId: 1, attributeRole: 'sales', name: '尺寸', skuFlag: true },
        { attributeId: 2, attributeRole: 'sales', name: '安装位置', skuFlag: false },
      ].map((attribute, index) => ({ ...attribute, valueType: 'text', options: [], requiredFlag: false, sortOrder: index + 1 })),
      specDimensions: [{ key: 'attribute_1', name: '尺寸', values: ['小', '大'] }],
      variants: [1, 2].map(index => ({
        id: id * 10 + index, variantLabel: '尺寸' + index, costPrice: missingCost && id === 12 && index === 2 ? undefined : 1300, displayMode: 'layered',
        stock: 5, salesAttributes: { attribute_1: index === 1 ? '小' : '大', attribute_2: '室内' },
      })),
      guidePrices: [] as Array<{ skuId: number; price: number }>,
      markupPrices: [] as Array<{ skuId: number; storeLevelId: number; price: number }>,
    }));
    await page.route(api + 'pricing', route => route.fulfill(ok(products)));
    await page.route(api + 'attribute-template-options', route => route.fulfill(ok([])));
    await page.route(api + 'price-level-options', route => route.fulfill(ok([level, { id: 2, name: '二级价格', sortOrder: 2 }])));
    await page.route('**/api/admin/' + kind + '-markup-configurations/options', route =>
      route.fulfill(ok([{ id: 9, storeLevelId: 1, priceCoefficient: 1.3 }])));
    const writes: Array<{ id: number; body: Record<string, unknown> }> = [];
    await page.route(api + 'pricing/*', route => {
      const id = Number(route.request().url().split('/').at(-1));
      const product = products.find(item => item.id === id)!;
      if (route.request().method() === 'GET') return route.fulfill(ok(product));
      expect(route.request().method()).toBe('PUT');
      const body = route.request().postDataJSON();
      writes.push({ id, body });
      if (id === 11 && writes.filter(w => w.id === id).length === 1) {
        return route.fulfill({ status: 400, json: { code: 400, message: '该商品保存失败' } });
      }
      return route.fulfill(ok(Object.assign(product, body)));
    });
    await page.goto(path);
    await expect(page.getByText('全部规格 4')).toBeVisible();
    return writes;
  }
  test(module + ' pricing sheet keeps sparse edits across filters, drawer, fullscreen and retry', async ({ page }) => {
    const writes = await open(page);
    const sheet = page.locator('.sheet-board');
    const rows = sheet.locator('tbody tr');
    await expect(rows.first()).toContainText('规格ID 122');
    const guide = sheet.locator('[data-row="0"][data-field="0"]');
    const rate = sheet.locator('[data-row="0"][data-field="1"]');
    const amount = sheet.locator('[data-row="0"][data-field="2"]');
    await guide.fill('0');
    await guide.press('ArrowRight');
    await expect(rate).toBeFocused();
    await rate.fill('1.21');
    await rate.press('End');
    await rate.press('ArrowLeft');
    await expect(rate).toBeFocused();
    await rate.press('End');
    await rate.press('ArrowRight');
    await expect(amount).toBeFocused();
    await amount.fill('1500');
    await amount.press('ArrowDown');
    await expect(sheet.locator('[data-row="1"][data-field="2"]')).toBeFocused();
    await expect(rate).toHaveText('1.15');
    await expect(rows.nth(1)).toHaveAttribute('data-active-row', '');
    await expect(sheet.locator('thead [data-active-column]').first()).toHaveText('一级价格');
    await sheet.getByLabel('查看商品详情 122').click();
    const drawer = page.locator('.t-drawer--open');
    await expect(drawer.getByText('规格ID 122')).toBeVisible();
    await expect(drawer.locator('.spec-summary')).toContainText('大');
    await expect(drawer.locator('[data-group="basic"]')).toContainText('大理石');
    await expect(drawer.locator('[data-group="sales"]')).toContainText('安装位置');
    await expect(drawer.locator('[data-group="sales"]')).not.toContainText('尺寸');
    await expect(drawer).not.toContainText('一级价格');
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await sheet.getByRole('button', { name: '全屏显示' }).click();
    await expect(sheet).toHaveClass(/expanded/);
    const search = sheet.getByPlaceholder('请输入商品名称/商品ID/规格ID');
    await search.fill('111');
    await expect(rows).toHaveCount(1);
    await guide.fill('1888');
    await search.clear();
    await page.keyboard.press('Escape');
    await expect(sheet).not.toHaveClass(/expanded/);
    const save = sheet.getByRole('button', { name: '保存', exact: true });
    await save.click();
    await expect(sheet.getByText('1 个规格未保存')).toBeVisible();
    expect(writes).toHaveLength(2);
    expect(writes[0]).toMatchObject({ id: 12, body: { expectedSpecRevision: 6,
      guidePrices: [{ skuId: 122, price: 0, priceSource: 'manual' }],
      markupPrices: [{ skuId: 122, price: 1500, priceCoefficient: 1.15, storeLevelId: 1, priceSource: 'manual' }] } });
    expect(writes[1]).toMatchObject({ id: 11, body: { guidePrices: [{ skuId: 111, price: 1888 }], markupPrices: [] } });
    await save.click();
    await expect(sheet.locator('.unsaved')).toBeEmpty();
    expect(writes.map(write => write.id)).toEqual([12, 11, 11]);
  });
  test(module + ' pricing sheet keeps cost read-only and opens the original editor to supply a missing cost', async ({ page }) => {
    const writes = await open(page, ['all'], true);
    const first = page.locator('.sheet-board tbody tr').first();
    await expect(first.locator('.sheet-value[aria-readonly="true"]')).toHaveCount(5);
    const detail = page.waitForResponse(response => response.url().endsWith('/pricing/12'), { timeout: 5000 });
    await first.getByLabel('补录成本价 122').click();
    expect((await detail).ok()).toBeTruthy();
    const editor = page.locator('.form-shell');
    await expect(editor).toBeVisible();
    await expect(editor.getByPlaceholder('请输入成本价').first()).toBeEditable();
    expect(writes).toHaveLength(0);
  });
  test(module + ' pricing sheet limits editing to matching view and price grants', async ({ page }) => {
    await open(page, ['pending.view','priced.view','pending.price'].map(key => prefix + key));
    const rows = page.locator('.sheet-board tbody tr');
    await expect(rows.first().locator('.guide-value')).toHaveAttribute('aria-readonly', 'false');
    await expect(rows.last().locator('.guide-value')).toHaveAttribute('aria-readonly', 'true');
    await expect(rows.last().locator('.price-source-badge').first()).toBeDisabled();
    await expect(rows.last().locator('.product-pricing')).toHaveCount(0);
  });
}
