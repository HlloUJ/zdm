import { expect, test, type Page } from '@playwright/test';
import { beforeCostEntry } from './pricing-editor-fixture';
import { expectReadonlySpecPicture, expectSpecTableFitsContent, expectSpecTableTextFits } from './price-table-feedback';
import { productAttributeVersionFixture } from './product-attribute-version-fixture';
import {
  recreatedSpecGroupFixture, sameNameSpecRemovalFixture,
} from './same-name-spec-removal';

export function registerOperationsSpecChangeCase(
  pagePath: string,
  api: string,
  installMocks: (page: Page, client: string) => Promise<void>,
) {
  const pricingPath = '/supply-chain' + pagePath.replace('-management', '-pricing');
  test('供应链批量手填金额保留原值，单改系数按成本计算', async ({page}) => {
    await page.addInitScript(() => localStorage.setItem('zdm-admin-token', 'dev-token'));
    await installMocks(page, 'supply-chain');
    const variants = [1000,1300].map((costPrice, index) => ({
      id:index+11, variantLabel:'尺寸'+index, displayMode:'single' as const, stock:1, costPrice,
    }));
    const product = {
      ...productAttributeVersionFixture({categoryId:5, attributes:[], variants, specDimensions:[]}),
      id:1, name:'两种尺寸的商品', categoryId:5, status:'warehouse', sourceStatus:'warehouse',
      totalStock:2, variants, guidePrices:[], markupPrices:[],
    };
    const endpoint = '**/api/admin/' + api;
    await page.route(endpoint + '/price-level-options', route =>
      route.fulfill({json:{code:0,data:[{id:1,name:'一级价格'}]}}));
    await page.route(endpoint + '/pricing', route => route.fulfill({json:{code:0,data:[beforeCostEntry(product)]}}));
    await page.route(endpoint + '/pricing/1', route => {
      if (route.request().method()==='PUT') Object.assign(product,route.request().postDataJSON());
      return route.fulfill({json:{code:0,data:product}});
    });
    await page.goto(pricingPath);
    const edit = page.getByText('补录成本价',{exact:true}).first();
    await edit.click();
    await page.getByRole('button',{name:'批量填写',exact:true}).click();
    const drawer = page.locator('.t-drawer--open');
    const prices = drawer.getByPlaceholder('请输入价格',{exact:true});
    await expect(prices).toHaveCount(2);
    for (const price of await prices.all()) await price.fill('1500');
    await drawer.getByRole('button',{name:'确认保存'}).click();
    const row = page.locator('.inline-removed-spec-table tbody tr').last();
    const guide = row.locator('.price-pair').first();
    const level = row.locator('.price-pair').last();
    const expectManualPrices = async () => {
      await expect(row.locator('.price-pair')).toHaveCount(2);
      for (const cell of [guide, level]) {
        await expect(cell.getByPlaceholder('请输入系数')).toHaveValue('1.15');
        await expect(cell.getByPlaceholder('请输入价格')).toHaveValue('1500.00');
        await expect(cell.getByText('约', { exact: true })).toHaveCount(0);
      }
    };
    await expectManualPrices();
    const save = page.locator('.form-submit-bar').getByRole('button',{name:'确认保存'});
    await save.click();
    await expect(page.locator('.sheet-board')).toBeVisible();
    for (const rows of [product.guidePrices, product.markupPrices]) {
      expect(rows).toMatchObject([{price:1500,priceCoefficient:1.5},{price:1500,priceCoefficient:1.15}]);
    }
    // A successful save replaces the stale cost row with the complete product.
    // Reload the missing-cost list fixture before opening the saved detail again.
    const reopenSavedProduct = async () => {
      await expect(edit).toHaveCount(0);
      await page.goto(pricingPath);
      await expect(edit).toBeVisible();
      await edit.click();
    };
    await reopenSavedProduct();
    await expectManualPrices();
    await guide.getByPlaceholder('请输入系数').fill('1.2');
    await expect(guide.getByPlaceholder('请输入价格')).toHaveValue('1560.00');
    await expect(guide.getByText('约', { exact: true })).toHaveCount(0);
    await expect(level.getByPlaceholder('请输入价格')).toHaveValue('1500.00');
    await expect(level.getByText('约', { exact: true })).toHaveCount(0);
    await save.click();
    await expect(page.locator('.sheet-board')).toBeVisible();
    expect(product.markupPrices).toMatchObject([{price:1500},{price:1500,priceCoefficient:1.15}]);
    expect(product.guidePrices).toMatchObject([{price:1500},{price:1560,priceCoefficient:1.2}]);
    await reopenSavedProduct();
    const price = level.getByPlaceholder('请输入价格');
    const coefficient = level.getByPlaceholder('请输入系数');
    await price.fill('2');
    await price.blur();
    await expect(coefficient).toHaveValue('0.00');
    await expect(level.getByText('约', { exact: true })).toHaveCount(0);
    await save.click();
    await expect(page.locator('.sheet-board')).toBeVisible();
    expect(product.markupPrices).toMatchObject([{ price: 1500 }, { price: 2, priceCoefficient: 0, priceSource: 'manual' }]);
    await reopenSavedProduct();
    await expect(price).toHaveValue('2.00');
    await expect(coefficient).toHaveValue('0.00');
    await expect(level.getByText('约', { exact: true })).toHaveCount(0);
    await coefficient.fill('1.25');
    await expect(price).toHaveValue('1625.00');
    await expect(guide.getByPlaceholder('请输入价格')).toHaveValue('1560.00');
  });

  for (const [title, makeFixture] of [
    ['pricing keeps only live SKUs when a removed group has a same-name peer', () => sameNameSpecRemovalFixture(false)],
    ['pricing excludes both sequential removals', () => sameNameSpecRemovalFixture(true)],
    ['pricing cannot attach an old price to a recreated group', recreatedSpecGroupFixture],
  ] as const) {
    test(title, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('zdm-admin-token', 'dev-token'));
      await installMocks(page, 'supply-chain');
      const { variants, specDimensions, removed } = makeFixture();
      const product = {
        ...productAttributeVersionFixture({ categoryId: 5, attributes: [], variants, specDimensions }),
        id: 1, name: '同名规格测试商品', categoryId: 5, status: 'warehouse',
        sourceStatus: 'selling', firstShelved: true, totalStock: 2, variants, specDimensions, specChanges: removed.map(task => ({...task, handled: true})),
        guidePrices: variants.map((row) => ({ skuId: row.id, price: 60, priceCoefficient: 2, costPrice: 30 })),
      };
      const endpoint = '**/api/admin/' + api;
      const ok = (data: unknown) => ({ code: 0, data });
      await page.route(endpoint + '/price-level-options', (route) => route.fulfill({ json: ok([]) }));
      await page.route(endpoint + '/pricing', (route) => route.fulfill({ json: ok([beforeCostEntry(product)]) }));
      let savedIds: number[] = [];
      await page.route(endpoint + '/pricing/1', (route) => {
        if (route.request().method() === 'PUT') {
          savedIds = route.request().postDataJSON().guidePrices.map((price: {skuId: number}) => price.skuId);
        }
        return route.fulfill({ json: ok(product) });
      });
      await page.goto(pricingPath);
      await page.getByText('补录成本价', { exact: true }).first().click();
      const table = page.locator('.inline-removed-spec-table');
      await expect(table.locator('tbody tr:not(.supplier-removed)')).toHaveCount(variants.length);
      await expect(table.locator('tr.supplier-removed input')).toHaveCount(0);
      await expect(table.locator('.spec-removal-pending')).toHaveCount(0);
      await expect(table.getByRole('group', {name:'已删除规格操作'})).toHaveCount(0);
      await page.getByRole('button', {name:'确认保存', exact:true}).click();
      await expect.poll(() => savedIds).toEqual(variants.map(variant => variant.id));
    });
  }

  test('supply pricing saves active specs only and keeps deleted prices out of the retry', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 820 });
    await page.addInitScript(() => localStorage.setItem('zdm-admin-token', 'dev-token'));
    await installMocks(page, 'supply-chain');
    const endpoint = '**/api/admin/' + api;
    const ok = (data: unknown) => ({ code: 0, message: 'ok', data });
    await page.route(endpoint + '/price-level-options', (route) => route.fulfill({ json: ok([]) }));
    await page.route('**/api/open/media/centered-video', (route) => route.fulfill({ status: 204 }));
    await page.route('**/api/open/media/spec-inline', route =>
      route.fulfill({ path: 'src/pages/store-services/default-image.png' }));
    const longTitle = '供应链销售属性组别完整名称需要在较窄窗口下单行展示';
    const longValue = '天然石材荔枝面浅灰色防渗透耐磨表面处理加厚定制款';
    const variant = (id: number, size: string) => ({
      id, displayMode: 'layered' as const, variantLabel: size, costPrice: 10, stock: 1,
      salesAttributes: { attribute_2: '同组规格', attribute_3: size, attribute_4: longValue },
    });
    const variants = [variant(11, '1.4米'), variant(13, '1.8米')].map(row => ({
      ...row, specImage: { field: 'attribute_3', mediaId: 501, url: '/api/open/media/spec-inline' },
    }));
    const specDimensions = [
      { key: 'attribute_2', name: longTitle, values: ['同组规格'] },
      { key: 'attribute_3', name: '规格', values: ['1.4米', '1.5米', '1.8米'] },
    ];
    const historicalVariant = variant(12, '1.5米');
    const removed = {
      skuId: 12, state: 'removed',
      snapshot: { variant: historicalVariant, guide: { price: 25, priceCoefficient: 2.5 } },
    };
    let attempts = 0;
    let saved = false;
    const product = () => ({
      ...productAttributeVersionFixture({ categoryId: 5, attributes: [], variants, specDimensions }),
      id: 1, name: '供应链规格删除测试商品', categoryId: 5,
      status: 'warehouse', sourceStatus: 'selling', totalStock: 2, firstShelved: true,
      attributes: [], variants, specDimensions, markupPrices: [],
      detail: '<div data-w-e-type="video"><video src="/api/open/media/centered-video" style="text-align: center"></video></div>',
      guidePrices: variants.map((row) => ({
        skuId: row.id, price: saved && row.id === 11 ? 28 : 20, priceCoefficient: saved && row.id === 11 ? 2.8 : 2,
        costPrice: 10, priceSource: 'manual',
      })),
      specChanges: [{ ...removed, handled: true, supplierRemoved: true }],
      specRevision: saved ? 5 : 4,
    });
    await page.route(endpoint + '/pricing', (route) => route.fulfill({ json: ok([beforeCostEntry(product())]) }));
    await page.route(endpoint + '/pricing/1', async (route) => {
      if (route.request().method() === 'PUT') {
        attempts++;
        expect(route.request().postDataJSON()).toEqual(expect.objectContaining({
          expectedSpecRevision: 4,
          removedSkuIds: [],
          guidePrices: [expect.objectContaining({ skuId: 11, price: 28 }), expect.objectContaining({ skuId: 13, price: 20 })],
        }));
        if (attempts === 1) {
          return route.fulfill({ status: 400, json: { code: 400, message: '请稍后再保存规格' } });
        }
        saved = true;
      }
      return route.fulfill({ json: ok(product()) });
    });

    await page.goto(pricingPath);
    const edit = page.getByText('补录成本价', { exact: true }).first();
    const table = page.locator('.inline-removed-spec-table');
    const historical = table.locator('tr.supplier-removed');
    const footer = page.locator('.form-submit-bar');
    await edit.click();
    const videoPreview = page.locator('.historical-rich-text').getByRole('button', { name: '点击播放视频', exact: true });
    await expect(videoPreview).toHaveAttribute('data-product-video-align', 'center');
    const [buttonBox, videoBlockBox] = await Promise.all([
      videoPreview.boundingBox(),
      videoPreview.locator('..').boundingBox(),
    ]);
    expect(Math.abs(buttonBox!.x + buttonBox!.width / 2 - videoBlockBox!.x - videoBlockBox!.width / 2)).toBeLessThanOrEqual(1);
    await expect(historical).toHaveCount(0);
    await expect(table.locator('tbody tr')).toHaveCount(2);
    await expect(table.getByText('1.5米',{exact:true})).toHaveCount(0);
    await expect(table.getByRole('group', {name:'已删除规格操作'})).toHaveCount(0);
    await expectReadonlySpecPicture(table, '1.4米');
    await expectSpecTableTextFits(table.getByText(longTitle, { exact: true }));
    await expectSpecTableTextFits(table.getByText(longValue, { exact: true }).first());
    await expect.poll(() => table.locator('.t-table__content').evaluate(
      (element) => element.scrollWidth - element.clientWidth,
    )).toBeGreaterThan(0);
    await page.setViewportSize({ width: 1920, height: 820 });
    await expectSpecTableFitsContent(table);
    await page.setViewportSize({ width: 1200, height: 820 });
    await expect(historical).toHaveCount(0);
    expect(attempts).toBe(0);
    await footer.getByRole('button', { name: '取消', exact: true }).click();

    await edit.click();
    await expect(historical).toHaveCount(0);
    await table.getByRole('row').filter({ hasText: '1.4米' }).getByPlaceholder('请输入价格', { exact: true }).fill('28');
    await expect(historical).toHaveCount(0);
    expect(attempts).toBe(0);
    const save = footer.getByRole('button', { name: '确认保存', exact: true });
    await save.click();
    await expect(page.getByText('请稍后再保存规格', { exact: true })).toBeVisible();
    await expect(historical).toHaveCount(0);
    await save.click();
    await expect(page.locator('.zdm-admin-feedback').filter({hasText:'修改成功'})).toBeVisible();
    await expect(page.locator('.product-list-identity').getByText('规格变更', { exact: true })).toHaveCount(0);
    await page.goto(pricingPath);
    await edit.click();
    const newSpec = table.getByRole('row').filter({ hasText: '1.8米' });
    await expect(table.getByRole('columnheader', { name: '规格处理', exact: true })).toHaveCount(0);
    await expect(table.getByText('保存该规格', { exact: true })).toHaveCount(0);
    await expect(newSpec.getByText('供应链新增', { exact: true })).toHaveCount(0);
    await expect(historical).toHaveCount(0);
    expect(attempts).toBe(2);
  });
}
