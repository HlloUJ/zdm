import { expect, test, type Page } from '@playwright/test';
import { expectPendingSpecRemovalStyle, expectSpecTableFitsContent, expectSpecTableTextFits } from './price-table-feedback';
import { productAttributeVersionFixture } from './product-attribute-version-fixture';
import { productWarehouseUrl } from './product-test-navigation';
import {
  expectRecreatedSpecGroupRemoval, expectSameNameRemovalKeepsOriginalRows,
  recreatedSpecGroupFixture, sameNameSpecRemovalFixture,
} from './same-name-spec-removal';

export function registerOperationsSpecChangeCase(
  pagePath: string,
  api: string,
  installMocks: (page: Page, client: string) => Promise<void>,
) {
  for (const [title, makeFixture, verify] of [
    ['operations keeps a locally removed row when the original group still has a same-name peer',
      () => sameNameSpecRemovalFixture(false), expectSameNameRemovalKeepsOriginalRows],
    ['operations keeps the later removal while its earlier-deleted peer still awaits confirmation',
      () => sameNameSpecRemovalFixture(true), expectSameNameRemovalKeepsOriginalRows],
    ['operations keeps a pending old group separate from the recreated group and hides it on local deletion',
      recreatedSpecGroupFixture, expectRecreatedSpecGroupRemoval],
  ] as const) {
    test(title, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('zdm-admin-token', 'dev-token'));
      await installMocks(page, 'admin');
      const { variants, specDimensions, removed, survivingValue } = makeFixture();
      const product = {
        ...productAttributeVersionFixture({ categoryId: 5, attributes: [], variants, specDimensions }),
        id: 1, name: '同名规格测试商品', categoryId: 5, supplierId: 2, status: 'warehouse',
        sourceStatus: 'selling', firstShelved: true, totalStock: 2, variants, specDimensions, specChanges: removed,
        guidePrices: variants.map((row) => ({ skuId: row.id, price: 60, priceCoefficient: 2, costPrice: 30 })),
      };
      const endpoint = '**/api/admin/' + api;
      const ok = (data: unknown) => ({ code: 0, data });
      await page.route(endpoint + '/price-level-options', (route) => route.fulfill({ json: ok([]) }));
      await page.route(endpoint, (route) => route.fulfill({ json: ok([product]) }));
      await page.route(endpoint + '/1', (route) => route.fulfill({ json: ok(product) }));
      await page.goto(productWarehouseUrl(pagePath));
      await page.getByText('编辑', { exact: true }).first().click();
      await verify(page, survivingValue);
    });
  }

  test('operations saves inline removed specifications with edited prices', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 820 });
    await page.addInitScript(() => localStorage.setItem('zdm-admin-token', 'dev-token'));
    await installMocks(page, 'admin');
    const endpoint = '**/api/admin/' + api;
    const ok = (data: unknown) => ({ code: 0, message: 'ok', data });
    await page.route(endpoint + '/price-level-options', (route) => route.fulfill({ json: ok([]) }));
    await page.route('**/api/open/media/centered-video', (route) => route.fulfill({ status: 204 }));
    const longTitle = '供应链销售属性组别完整名称需要在较窄窗口下单行展示';
    const longValue = '天然石材荔枝面浅灰色防渗透耐磨表面处理加厚定制款';
    const variant = (id: number, size: string) => ({
      id, displayMode: 'layered' as const, variantLabel: size, costPrice: 10, stock: 1,
      salesAttributes: { attribute_2: '同组规格', attribute_3: size, attribute_4: longValue },
    });
    const variants = [variant(11, '1.4米'), variant(13, '1.8米')];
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
    let priced = false;
    const product = () => ({
      ...productAttributeVersionFixture({ categoryId: 5, attributes: [], variants, specDimensions }),
      id: 1, name: '供应链规格删除测试商品', categoryId: 5, supplierId: 2,
      status: 'warehouse', sourceStatus: 'selling', totalStock: 2, firstShelved: true,
      attributes: [], variants, specDimensions, markupPrices: [],
      detail: '<div data-w-e-type="video"><video src="/api/open/media/centered-video" style="text-align: center"></video></div>',
      guidePrices: variants.map((row) => ({
        skuId: row.id, price: saved && row.id === 11 ? 28 : 20, priceCoefficient: saved && row.id === 11 ? 2.8 : 2,
        costPrice: 10, priceSource: 'manual',
      })),
      specChanges: [
        { ...removed, handled: saved },
        ...(!priced ? [{ skuId: 13, state: 'pricing' }] : []),
      ],
      operationsSpecRevision: priced ? 6 : saved ? 5 : 4,
    });
    await page.route(endpoint, (route) => route.fulfill({ json: ok([product()]) }));
    await page.route(endpoint + '/1', async (route) => {
      if (route.request().method() === 'PUT') {
        if (saved) {
          expect(route.request().postDataJSON()).toEqual(expect.objectContaining({
            expectedSpecRevision: 5,
            removedSkuIds: [],
            guidePrices: [expect.objectContaining({ skuId: 11, price: 28 }), expect.objectContaining({ skuId: 13, price: 20 })],
          }));
          priced = true;
          return route.fulfill({ json: ok(product()) });
        }
        attempts++;
        expect(route.request().postDataJSON()).toEqual(expect.objectContaining({
          expectedSpecRevision: 4,
          removedSkuIds: [12],
          guidePrices: [expect.objectContaining({ skuId: 11, price: 28 })],
        }));
        if (attempts === 1) {
          return route.fulfill({ status: 400, json: { code: 400, message: '请稍后再保存规格' } });
        }
        saved = true;
      }
      return route.fulfill({ json: ok(product()) });
    });

    await page.goto(productWarehouseUrl(pagePath));
    const edit = page.getByText('编辑', { exact: true }).first();
    const table = page.locator('.inline-removed-spec-table');
    const historical = table.locator('tr.supplier-removed');
    const footer = page.locator('.form-submit-bar');
    const stage = async () => {
      await historical.evaluate((element) => element.scrollIntoView({ block: 'center' }));
      await historical.hover();
      const popup = page.locator('.spec-removal-popup > .t-popup__content');
      await expect(popup).toBeVisible();
      const [tableBox, popupBox] = await Promise.all([
        table.locator('.t-table__content').boundingBox(),
        popup.boundingBox(),
      ]);
      expect(popupBox!.y + popupBox!.height).toBeLessThanOrEqual(tableBox!.y + tableBox!.height + 1);
      await page.getByRole('group', { name: '已删除规格操作' }).getByRole('button', { name: '删除', exact: true }).click();
      await expect(historical).toHaveCount(0);
      await expect(page.locator('.t-popconfirm:visible')).toHaveCount(0);
    };

    await edit.click();
    const videoPreview = page.locator('.historical-rich-text').getByRole('button', { name: '点击播放视频', exact: true });
    await expect(videoPreview).toHaveAttribute('data-product-video-align', 'center');
    const [buttonBox, videoBlockBox] = await Promise.all([
      videoPreview.boundingBox(),
      videoPreview.locator('..').boundingBox(),
    ]);
    expect(Math.abs(buttonBox!.x + buttonBox!.width / 2 - videoBlockBox!.x - videoBlockBox!.width / 2)).toBeLessThanOrEqual(1);
    await expect(table.locator('tbody tr').nth(1)).toHaveClass(/supplier-removed/);
    const archivedPrice = historical.getByPlaceholder('请输入价格', { exact: true });
    await expect(archivedPrice).toHaveValue('25.00');
    await archivedPrice.fill('30');
    await archivedPrice.blur();
    await expect(archivedPrice).toHaveValue('30.00');
    await expectPendingSpecRemovalStyle(historical, table.locator('tbody tr').first());
    await expect(historical.getByText('已删除', { exact: true })).toHaveCount(0);
    await expectSpecTableTextFits(table.getByText(longTitle, { exact: true }));
    await expectSpecTableTextFits(historical.getByText(longValue, { exact: true }));
    await expect.poll(() => table.locator('.t-table__content').evaluate(
      (element) => element.scrollWidth - element.clientWidth,
    )).toBeGreaterThan(0);
    await page.setViewportSize({ width: 1920, height: 820 });
    await expectSpecTableFitsContent(table);
    await page.setViewportSize({ width: 1200, height: 820 });
    await stage();
    expect(attempts).toBe(0);
    await footer.getByRole('button', { name: '取消', exact: true }).click();

    await edit.click();
    await expect(historical).toHaveCount(1);
    await table.getByRole('row').filter({ hasText: '1.4米' }).getByPlaceholder('请输入价格', { exact: true }).fill('28');
    await stage();
    expect(attempts).toBe(0);
    const save = footer.getByRole('button', { name: '确认保存', exact: true });
    await save.click();
    await expect(page.getByText('请稍后再保存规格', { exact: true })).toBeVisible();
    await expect(historical).toHaveCount(0);
    await save.click();
    await expect(page.getByText('保存成功', { exact: true })).toBeVisible();
    await expect(page.locator('.product-list-identity').getByText('规格变更', { exact: true })).toHaveCount(1);
    await edit.click();
    const newSpec = table.getByRole('row').filter({ hasText: '1.8米' });
    await expect(newSpec.getByRole('cell', { name: '1.8米 供应链新增', exact: true }).locator('.t-tag')).toHaveClass(/t-tag--primary/);
    await expect(table.getByRole('columnheader', { name: '规格处理', exact: true })).toHaveCount(0);
    await expect(table.getByText('保存该规格', { exact: true })).toHaveCount(0);
    await save.click();
    await expect(page.locator('.product-list-identity').getByText('规格变更', { exact: true })).toHaveCount(0);
    await edit.click();
    await expect(newSpec.getByText('供应链新增', { exact: true })).toHaveCount(0);
    await expect(historical).toHaveCount(0);
    expect(attempts).toBe(2);
  });
}
