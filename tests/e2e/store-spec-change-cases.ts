import { expect, test, type Page } from '@playwright/test';
import { expectPendingSpecRemovalStyle, expectSpecTableFitsContent, expectSpecTableTextFits } from './price-table-feedback';
import { productWarehouseUrl } from './product-test-navigation';
import {
  expectRecreatedSpecGroupRemoval, expectSameNameRemovalKeepsOriginalRows,
  recreatedSpecGroupFixture, sameNameSpecRemovalFixture,
} from './same-name-spec-removal';

export function registerStoreSpecChangeCase(
  modulePath: string,
  api: string,
  login: (page: Page) => Promise<void>,
  fixture: (overrides?: Record<string, unknown>) => { productId: number; skus: { skuId: number; label: string }[] },
) {
  for (const [title, makeFixture, verify] of [
    ['store keeps a locally removed row when the original group still has a same-name peer',
      () => sameNameSpecRemovalFixture(false), expectSameNameRemovalKeepsOriginalRows],
    ['store keeps the later removal while its earlier-deleted peer still awaits confirmation',
      () => sameNameSpecRemovalFixture(true), expectSameNameRemovalKeepsOriginalRows],
    ['store keeps a pending old group separate from the recreated group and hides it on local deletion',
      recreatedSpecGroupFixture, expectRecreatedSpecGroupRemoval],
  ] as const) {
    test(title, async ({ page }) => {
      await login(page);
      const { variants, specDimensions, removed, survivingValue } = makeFixture();
      const base = fixture();
      const product = fixture({
        specDimensions, specChanges: removed, specRevision: 1,
        skus: variants.map((row) => ({
          ...base.skus[0], ...row, skuId: row.id, label: row.variantLabel,
        })),
      });
      const endpoint = '**/api/admin/' + api;
      const ok = (data: unknown) => ({ code: 0, data });
      await page.route(endpoint, (route) => route.fulfill({ json: ok([product]) }));
      await page.route(endpoint + '/' + product.productId + '/edit-categories', (route) => route.fulfill({ json: ok([]) }));
      await page.route(endpoint + '/' + product.productId, (route) => route.fulfill({ json: ok(product) }));
      await page.goto(productWarehouseUrl(modulePath));
      await page.getByText('编辑', { exact: true }).first().click();
      await verify(page, survivingValue);
    });
  }

  test('store handles one removed SKU independently from pricing another', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 820 });
    await login(page);
    const pending = { skuId: 101, state: 'pricing' };
    const longTitle = '销售属性完整名称需要在较窄窗口下单行显示';
    const longValue = '天然石材荔枝面浅灰色防渗透耐磨表面处理加厚定制款';
    const specDimensions = [
      { key: 'attribute_2', name: '材质', values: ['原木'] },
      { key: 'attribute_3', name: '颜色', values: ['原色'] },
      { key: 'attribute_4', name: '长度', values: ['1.8米', '1.5米'] },
    ];
    const layeredSpec = (length: string) => ({
      displayMode: 'layered',
      salesAttributes: {
        attribute_2: '原木',
        attribute_3: '原色',
        attribute_4: length,
        attribute_5: '销售属性1',
        attribute_6: longValue,
        attribute_7: '销售属性3',
      },
    });
    const deleted = {
      skuId: 102,
      state: 'removed',
      handled: false,
      supplierRemoved: true,
      operationsRemoved: false,
      snapshot: { variant: { ...layeredSpec('1.5米'), variantLabel: '1.5米', salePrice: 125 } },
    };
    let tasks: (typeof pending | typeof deleted)[] = [pending, deleted];
    let revision = 3;
    let writes = 0;
    const record = () => fixture({
      specChanges: tasks, specRevision: revision, specDimensions, attributeNames: { attribute_7: longTitle },
      categoryCoefficient: 7,
      skus: [{
        ...fixture().skus[0], ...layeredSpec('1.8米'), label: '1.8米', costPrice: 4000, guidePrice: 0,
        salePrice: tasks.includes(pending) ? null : 28000,
        priceMode: tasks.includes(pending) ? 'manual' : 'auto',
        saleCoefficient: tasks.includes(pending) ? null : 7,
      }],
    });
    const ok = (data: unknown) => ({ code: 0, message: 'ok', data });
    await page.route('**/api/admin/' + api, route => route.fulfill({ json: ok([record()]) }));
    await page.route('**/api/admin/' + api + '/91/edit-categories', route =>
      route.fulfill({ json: ok([
        { id: 7, parentId: null, name: '门店餐桌', status: 'enabled', coefficient: 7 },
        { id: 9, parentId: null, name: '未配置系数', status: 'enabled', coefficient: null },
      ]) }));
    await page.route('**/api/admin/' + api + '/91', async route => {
      if (route.request().method() === 'PUT') {
        writes++;
        const body = route.request().postDataJSON();
        expect(body.expectedSpecRevision).toBe(revision);
        if (revision === 3) {
          expect(body.removedSkuIds).toEqual([102]);
          expect(body.skus).toEqual([]);
          tasks = [pending, { ...deleted, handled: true }];
        } else {
          expect(body.skus).toEqual([{ skuId: 101, priceMode: 'auto', saleCoefficient: 7, salePrice: 28000 }]);
          tasks = [{ ...deleted, handled: true }];
        }
        revision++;
      }
      return route.fulfill({ json: ok(record()) });
    });
    await page.goto(productWarehouseUrl(modulePath));
    await expect(page.locator('.product-list-identity').getByText('规格变更')).toHaveCount(1);
    const edit = page.getByText('编辑', { exact: true }).first();
    const table = page.locator('.inline-removed-spec-table');
    const viewport = table.locator('.t-table__content');
    const historical = table.locator('tr.supplier-removed');
    const footer = page.locator('.form-submit-bar');
    const stage = async () => {
      await historical.evaluate((element) => element.scrollIntoView({ block: 'center' }));
      await historical.hover();
      const popup = page.locator('.spec-removal-popup > .t-popup__content');
      await expect(popup).toBeVisible();
      await expect(popup.getByText(deleted.operationsRemoved
        ? deleted.supplierRemoved ? '供应链、运营均已删除此规格' : '运营已删除此规格'
        : '供应链已删除此规格', { exact: true })).toBeVisible();
      const [rowBox, tableBox, popupBox] = await Promise.all([
        historical.boundingBox(),
        viewport.boundingBox(),
        popup.boundingBox(),
      ]);
      expect(popupBox!.y).toBeGreaterThanOrEqual(rowBox!.y + rowBox!.height - 1);
      expect(popupBox!.y + popupBox!.height).toBeGreaterThan(tableBox!.y + tableBox!.height);
      expect(Math.abs(popupBox!.x + popupBox!.width / 2 - tableBox!.x - tableBox!.width / 2)).toBeLessThanOrEqual(1);
      await page.getByRole('group', { name: '已删除规格操作' }).getByRole('button', { name: '删除', exact: true }).click();
      await expect(historical).toHaveCount(0);
      await expect(page.locator('.t-popconfirm:visible')).toHaveCount(0);
    };

    await edit.click();
    const archivedCells = historical.getByRole('cell');
    await expect(archivedCells.nth(1)).toHaveText('-');
    await expect(archivedCells.nth(2)).toHaveText('-');
    await expect(table.getByRole('cell', { name: '4000.00', exact: true })).toHaveCount(1);
    await expect(table.getByRole('cell', { name: '0.00', exact: true })).toHaveCount(1);
    const archivedPrice = historical.getByPlaceholder('售价', { exact: true });
    await expect(archivedPrice).toHaveValue('125.00');
    await archivedPrice.fill('135');
    await archivedPrice.blur();
    await expect(archivedPrice).toHaveValue('135.00');
    await expect(table.locator('td.spec-mixed-shared-cell[rowspan="2"]')).toHaveCount(2);
    await expect(table.getByRole('cell', { name: '原木', exact: true })).toHaveCount(1);
    await expect(table.getByRole('cell', { name: '原色', exact: true })).toHaveCount(1);
    await expectPendingSpecRemovalStyle(historical, table.locator('tbody tr').first());
    await expect(historical.getByText('已删除', { exact: true })).toHaveCount(0);
    await expectSpecTableTextFits(table.getByText(longTitle, { exact: true }));
    await expectSpecTableTextFits(historical.getByText(longValue, { exact: true }));
    await expect.poll(() => viewport.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeGreaterThan(0);
    await page.setViewportSize({ width: 2400, height: 820 });
    await expectSpecTableFitsContent(table);
    await page.setViewportSize({ width: 1200, height: 820 });
    await stage();
    expect(writes).toBe(0);
    await footer.getByRole('button', { name: '取消', exact: true }).click();
    deleted.supplierRemoved = false;
    deleted.operationsRemoved = true;
    await edit.click();
    await stage();
    expect(writes).toBe(0);
    await footer.getByRole('button', { name: '取消', exact: true }).click();
    deleted.supplierRemoved = true;
    await edit.click();
    await expect(historical).toHaveCount(1);
    await stage();
    await footer.getByRole('button', { name: '确认保存', exact: true }).click();
    await expect(page.getByText('保存成功', { exact: true })).toBeVisible();
    expect(writes).toBe(1);
    await edit.click();
    await expect(historical).toHaveCount(0);
    const newSpec = table.getByRole('row').filter({ hasText: '供应链新增' });
    await expect(newSpec.getByRole('cell', { name: '1.8米 供应链新增', exact: true }).locator('.t-tag')).toHaveClass(/t-tag--primary/);
    const mode = newSpec.locator('.price-source-badge');
    const coefficient = newSpec.getByPlaceholder('系数', { exact: true });
    const price = newSpec.getByPlaceholder('售价', { exact: true });
    await expect(mode).toHaveText('跟');
    await expect(coefficient).toHaveValue('7.00');
    await expect(price).toHaveValue('28000.00');
    const category = page.locator('.t-cascader input');
    await category.click();
    await page.locator('.t-cascader__item').getByText('未配置系数', { exact: true }).click();
    await expect(mode).toHaveText('跟');
    await expect(coefficient).toHaveValue('');
    await expect(price).toHaveValue('');
    await coefficient.fill('2');
    await coefficient.blur();
    await expect(mode).toHaveText('手');
    await expect(price).toHaveValue('8000.00');
    await category.click();
    await page.locator('.t-cascader__item').getByText('门店餐桌', { exact: true }).click();
    await expect(price).toHaveValue('8000.00');
    await mode.click();
    await page.locator('.t-dialog:visible').getByRole('button', { name: '确认更改价格浮动方式', exact: true }).click();
    await expect(mode).toHaveText('跟');
    await expect(price).toHaveValue('28000.00');
    await expect(table.getByRole('columnheader', { name: '规格处理', exact: true })).toHaveCount(0);
    await expect(table.getByText('保存该规格', { exact: true })).toHaveCount(0);
    await footer.getByRole('button', { name: '确认保存', exact: true }).click();
    await expect(page.getByText('门店测试商品', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('规格变更', { exact: true })).toHaveCount(0);
  });
}
