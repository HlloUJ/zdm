import { test, expect, type Page } from '@playwright/test';
import { pastePrice } from './price-paste';
import { expectProductDrawerAtWidthLimit } from './drawer-standard-assertions';
import { installAdminApiMocks as finished } from './admin-api-mocks';
import { installAdminApiMocks as accessory } from './accessory-api-mocks';

for (const kind of ['finished', 'accessory'] as const) {
  const module = kind === 'finished' ? 'finished-stock' : 'accessory';
  const path = '/supply-chain/' + module + '-pricing';
  const prefix = 'supply-chain.' + module + '-pricing.';
  const api = '**/api/admin/' + kind + '-products/';
  async function open(page: Page, permissions = ['all'], missingCostSku?: number) {
    await page.addInitScript(grants => {
      localStorage.setItem('zdm-admin-token', 'dev-token');
      localStorage.setItem('zdm-admin-user', JSON.stringify({ id: 1, name: '定价员', clientCode: 'supply-chain',
        roles: ['OPERATOR'], permissions: grants, dataPermission: 'all' }));
    }, permissions);
    await (kind === 'finished' ? finished : accessory)(page);
    await page.route('**/api/open/media/pricing-*', route => route.fulfill({ path: 'src/pages/store-services/default-image.png' }));
    const ok = (data: unknown) => ({ json: { code: 0, data } });
    const level = { id: 1, name: '一级价格', sortOrder: 1 };
    const products = [11, 12].map(id => ({
      id, name: '商品' + id, status: 'warehouse', pricingStatus: id === 11 ? 'priced' : 'pending',
      createdAt: '2026-11-' + id, specRevision: 6, categoryId: 5, templateVersionId: 1, templateRevision: 0,
      detail: '<p>天然石材纹理略有差异</p>',
      mainImageUrls: id === 12 ? ['/api/open/media/pricing-cover', '/api/open/media/pricing-other'] : [],
      attributes: [
        { attributeId: 3, attributeName: '商品属性1（共享）', value: '大理石' },
        { attributeId: 4, attributeName: '商品属性2（专属）', value: '镜面抛光' },
        { attributeId: 5, attributeName: '安装说明', value: '请在安装前检查台面并核对墙面尺寸，提前预留进出水管的位置。' },
      ],
      attributeTemplateSnapshot: [
        { attributeId: 3, attributeRole: 'product', name: '商品属性1（共享）', skuFlag: false },
        { attributeId: 4, attributeRole: 'product', name: '商品属性2（专属）', skuFlag: false },
        { attributeId: 5, attributeRole: 'product', name: '安装说明', skuFlag: false },
        { attributeId: 6, attributeRole: 'sales', name: '销售属性1（专属）', skuFlag: false },
        { attributeId: 1, attributeRole: 'sales', name: '尺寸', skuFlag: true },
        { attributeId: 2, attributeRole: 'sales', name: '安装位置', skuFlag: false },
      ].map((attribute, index) => ({ ...attribute, valueType: 'text', options: [], requiredFlag: false, sortOrder: index + 1 })),
      specDimensions: [{ key: 'attribute_1', name: '尺寸', values: ['小', '大'] }],
      variants: [1, 2].map(index => ({
        id: id * 10 + index, variantLabel: '尺寸' + index, costPrice: id * 10 + index === missingCostSku ? undefined : 1300, displayMode: 'layered',
        specImage: { field: 'attribute_1', mediaId: id * 10 + index, url: '/api/open/media/pricing-spec-' + (id * 10 + index) },
        stock: 5, salesAttributes: { attribute_1: index === 1 ? '小' : '大', attribute_2: '室内', attribute_6: '单盆' },
      })),
      guidePrices: [] as Array<{ skuId: number; price: number }>,
      markupPrices: [] as Array<{ skuId: number; storeLevelId: number; price: number }>,
    }));
    await page.route(api + 'form-options', route => route.fulfill(ok({
      attributes: [], categories: [{ id: 5, name: '浴室柜 / 壁挂式浴室柜 / 单盆壁挂式浴室柜 / 台上盆单盆壁挂式浴室柜' }],
    })));
    await page.route(api + 'pricing', route => route.fulfill(ok(products)));
    await page.route(api + 'attribute-template-options', route => route.fulfill(ok([])));
    await page.route(api + 'price-level-options', route => route.fulfill(ok([level, { id: 2, name: '二级价格', sortOrder: 2 }])));
    await page.route('**/api/admin/' + kind + '-guide-price-setting', route =>
      route.fulfill(ok({ priceCoefficient: 2.35 })));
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
  test(module + ' 定价粘贴先去空格再校验，无效输入不更改系数及关联金额', async ({ page }) => {
    const writes = await open(page);
    const sheet = page.locator('.sheet-board');
    const rate = sheet.locator('[data-row="0"][data-field="2"]');
    const amount = sheet.locator('[data-row="0"][data-field="3"]');
    await rate.focus();
    expect(await pastePrice(rate, ' 1 .　2 5 ')).toBe(true);
    await expect(rate).toHaveText('1.25');
    await expect(amount).toHaveText('1,625.00');
    await rate.selectText();
    await rate.press('Space');
    for (const text of ['1 000', '0.1 23', '　', '1x2']) {
      expect(await pastePrice(rate, text)).toBe(true);
      expect(await rate.textContent()).toBe('1.25');
    }
    await amount.focus();
    expect(await pastePrice(amount, '1 300 000')).toBe(true);
    await expect(amount).toHaveText('1625.00');
    expect(await pastePrice(amount, '2 6 0 0')).toBe(true);
    await expect(rate).toHaveText('2.00');
    await sheet.getByRole('button', { name: '保存', exact: true }).click();
    await expect(sheet.locator('.unsaved')).toBeEmpty();
    expect(writes).toMatchObject([{ id: 12, body: { markupPrices: [
      { skuId: 122, storeLevelId: 1, price: 2600, priceCoefficient: 2, priceSource: 'manual' },
    ] } }]);
  });
  test(module + ' pricing sheet previews the product cover and keeps SKU photos in details', async ({ page }) => {
    await open(page);
    const sheet = page.locator('.sheet-board');
    const thumbnail = (sku: number) => sheet.getByLabel('查看图片 ' + sku, { exact: true });
    for (const sku of [121, 122]) {
      await expect(thumbnail(sku).locator('img')).toHaveAttribute('src', '/api/open/media/pricing-cover');
    }
    await expect(thumbnail(112)).toBeDisabled();
    await expect(thumbnail(112).locator('img')).toHaveAttribute('src', /default-image\.png/);
    await thumbnail(122).click();
    const preview = page.locator('.zdm-media-preview');
    await expect(preview.getByText('封面图', { exact: true })).toBeVisible();
    await expect(preview.locator('img')).toHaveAttribute('src', '/api/open/media/pricing-cover');
    await page.keyboard.press('Escape');
    await expect(preview).toBeHidden();
    await sheet.getByLabel('查看商品详情 122').click();
    await expect(page.locator('.t-drawer--open .product-photo img')).toHaveAttribute('src', '/api/open/media/pricing-spec-122');
  });
  test(module + ' pricing sheet keeps sparse edits across filters, drawer, fullscreen and retry', async ({ page }) => {
    const writes = await open(page);
    const sheet = page.locator('.sheet-board');
    const rows = sheet.locator('tbody tr');
    await expect(rows.first()).toContainText('规格ID 122');
    const guide = sheet.locator('[data-row="0"][data-field="1"]');
    const rate = sheet.locator('[data-row="0"][data-field="2"]');
    const amount = sheet.locator('[data-row="0"][data-field="3"]');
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
    await expect(sheet.locator('[data-row="1"][data-field="3"]')).toBeFocused();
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
    expect(writes[1]).toMatchObject({ id: 11, body: { guidePrices: [{ skuId: 111, price: 1888, priceCoefficient: 1.45 }], markupPrices: [] } });
    await save.click();
    await expect(sheet.locator('.unsaved')).toBeEmpty();
    expect(writes.map(write => write.id)).toEqual([12, 11, 11]);
  });
  test(module + ' pricing sheet separates cost and edits guide pairs independently of store levels', async ({ page }) => {
    const writes = await open(page);
    const sheet = page.locator('.sheet-board');
    const headings = sheet.locator('thead tr').first().locator('th');
    await expect(headings.nth(3)).toHaveText('成本价');
    await expect(headings.nth(4)).toHaveText('指导价');
    await expect(headings.nth(5)).toHaveText('一级价格');
    const first = sheet.locator('tbody tr').first();
    await expect(first.locator('td').nth(3)).toHaveText('1,300.00');
    await expect(first).not.toContainText(/成：|指：/);
    const guide = first.locator('[data-price-key="guide"]');
    const rate = guide.getByRole('textbox', { name: /指导价系数/ });
    const amount = guide.getByRole('textbox', { name: /指导价(，未填写)?$/ });
    await expect(rate).toHaveAttribute('data-placeholder', '系数');
    await expect(amount).toHaveAttribute('data-placeholder', '指导价');
    await rate.fill('1.21');
    await expect(amount).toHaveText('1,573.00');
    await rate.press('End');
    await rate.press('ArrowRight');
    await expect(amount).toBeFocused();
    await amount.fill('1500');
    await expect(rate).toHaveText('1.15');
    await amount.press('Home');
    await amount.press('ArrowLeft');
    await expect(rate).toBeFocused();
    await rate.press('ArrowDown');
    const second = sheet.locator('tbody tr').nth(1).locator('[data-price-key="guide"]');
    await expect(second.getByRole('textbox').first()).toBeFocused();
    await expect(sheet.locator('thead [data-active-column]').first()).toHaveText('指导价');
    await second.getByRole('button', { name: '手工价格，点击切换跟随配置' }).click();
    await page.getByRole('button', { name: '确认更改价格浮动方式' }).click();
    await expect(second.getByRole('textbox')).toHaveText(['2.35', '3,055.00']);
    await expect(first.locator('[data-price-key="level_1"] .blank')).toHaveCount(2);
    await sheet.getByRole('button', { name: '保存', exact: true }).click();
    await expect(sheet.locator('.unsaved')).toBeEmpty();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ id: 12, body: { markupPrices: [], guidePrices: [
      { skuId: 122, price: 1500, priceCoefficient: 1.15, priceSource: 'manual' },
      { skuId: 121, price: 3055, priceCoefficient: 2.35, priceSource: 'auto' },
    ] } });
  });
  test(module + ' pricing sheet shows a plain product identity and responsive detail fields', async ({ page }) => {
    await page.setViewportSize({ width: 1745, height: 860 });
    const writes = await open(page);
    const sheet = page.locator('.sheet-board');
    const product = sheet.locator('[data-product="12"]').first();
    await product.hover();
    await expect(product).toContainText('商品ID 12');
    await expect(sheet.getByText('定价', { exact: true })).toHaveCount(0);
    await expect(product.locator('a, button, [tabindex]')).toHaveCount(0);
    await sheet.getByRole('button', { name: '全屏显示' }).click();
    const header = sheet.locator('.t-table__affixed-header-elm');
    await expect(header).toHaveCSS('border-right-width', '0px');
    const detail = sheet.getByLabel('查看商品详情 122');
    await expect.poll(async () => {
      const head = await header.getByText('操作', { exact: true }).boundingBox();
      const link = await detail.boundingBox();
      return Math.abs(head!.x + head!.width / 2 - link!.x - link!.width / 2);
    }).toBeLessThanOrEqual(1);
    await detail.click();
    const drawer = page.locator('.t-drawer--open .sheet-product');
    const basic = drawer.locator('[data-group="basic"]');
    const sales = drawer.locator('[data-group="sales"]');
    await expect(drawer.locator('.product-name + .product-category')).toHaveText('浴室柜 / 壁挂式浴室柜 / 单盆壁挂式浴室柜 / 台上盆单盆壁挂式浴室柜');
    await expect(drawer.locator('.spec-pair')).toHaveText(/尺寸\s*大/);
    await expect(drawer.locator('.spec-value')).toHaveCSS('font-weight', '400');
    await expect(sales.locator('.field-value').first()).toHaveCSS('font-weight', '400');
    await expect(basic).not.toContainText('商品分类');
    const pair = basic.locator('tr').filter({ hasText: '商品属性1（共享）' });
    await expect(pair.locator('.field-label')).toHaveText(['商品属性1（共享）', '商品属性2（专属）']);
    await expect(pair.locator('.field-value')).toHaveText(['大理石', '镜面抛光']);
    await expect(basic.locator('tr')).toHaveCount(2);
    await expect(basic.locator('tr').last().locator('.field-value')).toContainText('预留进出水管');
    await expect(sales.locator('tr')).toHaveCount(1);
    await expect(sales.locator('.field-label')).toHaveText(['销售属性1（专属）', '安装位置']);
    // The two groups keep their field columns aligned even when labels differ in length.
    const offset = await drawer.evaluate(el => {
      const secondColumn = (group: string) => el.querySelector(
        '[data-group="' + group + '"] td:nth-child(3) .field-label',
      )!.getBoundingClientRect().left;
      return Math.abs(secondColumn('basic') - secondColumn('sales'));
    });
    expect(offset).toBeLessThanOrEqual(1);
    const story = drawer.locator('.product-story');
    await expect(story.getByText('图文描述', { exact: true })).toBeVisible();
    await expect(story).not.toContainText('宝贝详情');
    await expect(story.locator('.historical-rich-text')).toContainText('天然石材纹理略有差异');
    expect(await story.evaluate(el => el.clientWidth - el.querySelector('.historical-rich-text')!.clientWidth)).toBe(0);
    await page.setViewportSize({ width: 560, height: 820 });
    const panel = page.locator('.t-drawer--open .t-drawer__content-wrapper');
    await expectProductDrawerAtWidthLimit(panel);
    await expect(basic.locator('tr')).toHaveCount(2);
    await expect(pair.locator('.field-value')).toHaveText(['大理石', '镜面抛光']);
    await expect(sales.locator('tr')).toHaveCount(1);
    await expect(sales.locator('tr .field-label')).toHaveText(['销售属性1（专属）', '安装位置']);
    await expect(basic.locator('.field-value').last()).toHaveCSS('white-space', 'nowrap');
    await expect(basic.locator('.field-label').first()).toHaveCSS('white-space', 'nowrap');
    await expect.poll(() => basic.locator('table').evaluate(table => table.scrollWidth > table.clientWidth)).toBe(true);
    await expect.poll(() => sales.locator('table').evaluate(table => table.scrollWidth > table.clientWidth)).toBe(true);
    expect(await panel.evaluate(el => el.scrollWidth === el.clientWidth)).toBe(true);
    await page.mouse.click(20, 300);
    await expect(drawer).toHaveCount(0);
    await expect(sheet).toHaveClass(/expanded/);
    expect(writes).toHaveLength(0);
  });
  test(module + ' pricing sheet keeps cost read-only and opens the original editor to supply a missing cost', async ({ page }) => {
    const writes = await open(page, ['all'], 122);
    const first = page.locator('.sheet-board tbody tr').first();
    await expect(first.locator('.sheet-value[aria-readonly="true"]')).toHaveCount(6);
    const detail = page.waitForResponse(response => response.url().endsWith('/pricing/12'), { timeout: 5000 });
    await first.getByLabel('补录成本价 122').click();
    expect((await detail).ok()).toBeTruthy();
    const editor = page.locator('.form-shell');
    await expect(editor).toBeVisible();
    await expect(editor.getByPlaceholder('请输入成本价').first()).toBeEditable();
    expect(writes).toHaveLength(0);
  });
  test(module + ' pricing sheet limits editing to matching view and price grants', async ({ page }) => {
    await open(page, ['pending.view','priced.view','pending.price'].map(key => prefix + key), 111);
    const rows = page.locator('.sheet-board tbody tr');
    await expect(rows.first().locator('[data-price-key="guide"] [aria-readonly="false"]')).toHaveCount(2);
    await expect(rows.last().locator('[data-price-key="guide"] [aria-readonly="true"]')).toHaveCount(2);
    await expect(rows.nth(2).locator('[data-price-key="guide"] [aria-readonly="true"]')).toHaveCount(2);
    await expect(rows.last().locator('.price-source-badge').first()).toBeDisabled();
    await expect(rows.last().locator('.cost-line')).toContainText('未填写');
    await expect(rows.last().getByText('补录成本价', { exact: true })).toHaveCount(0);
    await expect(rows.last().getByText('定价', { exact: true })).toHaveCount(0);
  });
}
