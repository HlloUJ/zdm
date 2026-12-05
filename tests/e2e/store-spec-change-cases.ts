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
    await page.getByText('编辑', { exact: true }).first().click();
    const historical = page.getByRole('row').filter({ hasText: '供应链已删除' });
    await expect(historical).toContainText('125.00');
    await historical.getByText('删除', { exact: true }).click();
    await page.locator('.t-popconfirm').getByText('确定', { exact: true }).click();
    await expect(historical).toHaveCount(0);
    await expect(page.getByText('待定价', { exact: true })).toBeVisible();
    await page.getByText('保存该规格', { exact: true }).click();
    await expect(page.getByText('待定价', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '返回列表' }).click();
    await expect(page.getByText('门店测试商品', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('规格变更', { exact: true })).toHaveCount(0);
  });
}
