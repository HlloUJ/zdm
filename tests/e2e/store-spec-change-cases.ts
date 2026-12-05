import { expect, test, type Page } from '@playwright/test';
import { productWarehouseUrl } from './product-test-navigation';

export function registerStoreSpecChangeCase(
  modulePath: string,
  api: string,
  login: (page: Page) => Promise<void>,
  fixture: (overrides?: Record<string, unknown>) => { id: number; skus: { skuId: number; label: string }[] },
) {
  test('store handles one removed SKU independently from pricing another', async ({ page }) => {
    await login(page);
    const pending = { skuId: 101, state: 'pricing' };
    const deleted = { skuId: 102, state: 'removed', snapshot: { variant: { variantLabel: '1.5米', salePrice: 125 } } };
    let tasks = [pending, deleted];
    let revision = 3;
    let writes = 0;
    const record = () => fixture({
      specChanges: tasks, specRevision: revision,
      skus: [{ ...fixture().skus[0], label: '1.8米', salePrice: 150, priceMode: 'manual', saleCoefficient: 1.5 }],
    });
    const ok = (data: unknown) => ({ code: 0, message: 'ok', data });
    await page.route('**/api/admin/' + api, route => route.fulfill({ json: ok([record()]) }));
    await page.route('**/api/admin/' + api + '/41/edit-categories', route =>
      route.fulfill({ json: ok([{ id: 7, parentId: null, name: '门店餐桌', status: 'enabled', coefficient: 1.5 }]) }));
    await page.route('**/api/admin/' + api + '/41', async route => {
      if (route.request().method() === 'PUT') {
        writes++;
        const body = route.request().postDataJSON();
        expect(body.expectedSpecRevision).toBe(revision);
        if (revision === 3) {
          expect(body.removedSkuIds).toEqual([102]);
          expect(body.skus).toEqual([]);
          tasks = [pending];
        } else {
          expect(body.skus.map((sku: { skuId: number }) => sku.skuId)).toEqual([101]);
          tasks = [];
        }
        revision++;
      }
      return route.fulfill({ json: ok(record()) });
    });
    await page.goto(productWarehouseUrl(modulePath));
    await expect(page.locator('.product-list-identity').getByText('规格变更')).toHaveCount(1);
    const edit = page.getByText('编辑', { exact: true }).first();
    const table = page.locator('.inline-removed-spec-table');
    const historical = table.locator('tr.supplier-removed');
    const footer = page.locator('.form-submit-bar');
    const stage = async () => {
      await historical.evaluate((element) => element.scrollIntoView({ block: 'center' }));
      await historical.hover();
      const popup = page.locator('.spec-removal-popup > .t-popup__content');
      await expect(popup).toBeVisible();
      const [rowBox, tableBox, popupBox] = await Promise.all([
        historical.boundingBox(),
        table.locator('.t-table__content').boundingBox(),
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
    await expect(historical).toContainText('125.00');
    await expect(historical.locator('input')).toHaveCount(0);
    await stage();
    expect(writes).toBe(0);
    await footer.getByRole('button', { name: '取消', exact: true }).click();
    await edit.click();
    await expect(historical).toHaveCount(1);
    await stage();
    await footer.getByRole('button', { name: '确认保存', exact: true }).click();
    await expect(page.getByText('保存成功', { exact: true })).toBeVisible();
    expect(writes).toBe(1);
    await edit.click();
    await expect(historical).toHaveCount(0);
    await expect(page.getByText('待定价', { exact: true })).toBeVisible();
    await page.getByText('保存该规格', { exact: true }).click();
    await expect(page.getByText('待定价', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '返回列表' }).click();
    await expect(page.getByText('门店测试商品', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('规格变更', { exact: true })).toHaveCount(0);
  });
}
