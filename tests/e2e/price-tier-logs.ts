import { expect, type Page } from '@playwright/test';

export async function checkPriceTierLogs(page: Page, api: string) {
  const slab = api === 'slabs';
  const variants = [{ skuId: 11, variantLabel: '规格 A' }, { skuId: 12, variantLabel: '规格 B' }];
  const empty = { storeLevelId: 5, storeLevelName: '华南中心店', priceCoefficient: null, price: null, priceSource: 'auto' };
  const tiers = (priced: boolean) => variants.map(({ skuId }) => ({
    ...empty, skuId, ...(priced && skuId === 11 ? { priceSource: 'manual', priceCoefficient: 0, price: 0 } : {}),
  }));
  function record(id: number, add: boolean, priced: boolean) {
    const level = slab ? [{ ...tiers(priced)[0] }] : tiers(priced);
    const all = level.flatMap((row) => [
      { ...row, storeLevelId: 4, storeLevelName: '华东中心店', priceCoefficient: 1.5, price: 150 },
      row,
      { ...row, storeLevelId: 6, storeLevelName: '华中中心店', priceCoefficient: 2, price: 200 },
    ]);
    const before = add ? [] : slab ? level : all;
    const after = add ? level : before.filter((row) => row.storeLevelId !== empty.storeLevelId);
    const action = add ? '新增价格层级' : '移除价格层级';
    return {
      id, slabId: 1, productId: 1, slabName: '历史大板', productName: '历史商品',
      operationType: 'PRICE_UPDATE', operationSource: 'MANUAL', operatorName: '运营人员',
      operationSummary: priced ? action + '「华南中心店」' : slab ? action : '修改价格',
      changeDetails: JSON.stringify(slab ? { 价格层级: { before, after } } : {
        销售规格: { before: variants, after: variants }, 层级价格: { before, after },
      }),
    };
  }
  const records = [record(1, true, false), record(2, false, false), record(3, false, true)];
  await page.route('**/api/admin/' + api + '/operation-logs**', (route) => {
    const id = Number(new URL(route.request().url()).pathname.split('/').pop());
    const data = id ? records[id - 1] : { records, total: records.length };
    return route.fulfill({ json: { code: 0, data } });
  });
  await page.getByRole('main').getByText('操作日志', { exact: true }).click();
  const drawer = page.locator('.t-drawer--open');
  const dialog = page.locator('.t-dialog:visible').filter({ hasText: '操作详情' });
  for (const [index, action] of ['新增价格层级', '移除价格层级', '移除价格层级'].entries()) {
    const row = drawer.locator('tbody tr').nth(index);
    await expect(row).toContainText(action + '「华南中心店」');
    await row.getByText('详情', { exact: true }).click();
    await expect(dialog).toContainText(action + '「华南中心店」');
    if (index === 0) {
      await expect(dialog).not.toContainText('变更对比');
      await expect(dialog).not.toContainText('修改前');
    } else if (slab) {
      const after = dialog.locator('.operation-log-diff-value--after');
      await expect(after).toContainText(index === 2 ? '价格：0.00' : '价格：未填写');
      await expect(after.locator('span').first()).toHaveCSS('text-decoration-line', 'line-through');
      await expect(after.locator('.price-source-badge')).toHaveText(index === 2 ? '手' : '跟');
      await expect(after.locator('.price-source-badge')).toHaveCSS('text-decoration-line', 'line-through');
    } else {
      const after = dialog.locator('.change-side--after');
      await expect(after.getByRole('columnheader')).toHaveText(['商品规格', '成本价', '指导价', '华东中心店', '华南中心店', '华中中心店', '数量']);
      await expect(after.locator('th .sales-value-deleted')).toHaveText('华南中心店');
      const deleted = after.locator('.sales-tier-deleted');
      await expect(deleted).toHaveCount(2);
      await expect(deleted.first()).toContainText(index === 2 ? '价格：0.00' : '价格：-');
      await expect(deleted.last()).toContainText('价格：-');
      await expect(deleted.first()).toHaveCSS('text-decoration-line', 'line-through');
      await expect(deleted.locator('.price-source-badge')).toHaveText([index === 2 ? '手' : '跟', '跟']);
      await expect(deleted.first().locator('.price-source-badge')).toHaveCSS('text-decoration-line', 'line-through');
      await expect(after.locator('td .sales-value-deleted, .sales-value-changed')).toHaveCount(0);
      await expect(dialog.locator('.change-side--before .sales-tier-deleted')).toHaveCount(0);
      await expect(after).toContainText('价格：150.00');
      await expect(after).toContainText('价格：200.00');
    }
    await dialog.getByRole('button', { name: '关闭', exact: true }).last().click();
    await expect(dialog).not.toBeVisible();
  }
}
