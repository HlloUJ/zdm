import { expect, type Page } from '@playwright/test';
import { productWarehouseUrl } from './product-test-navigation';

export async function checkSpecImageLogs(page: Page, kind: 'finished' | 'accessory', layered: boolean, deletion = false) {
  const dimensions = layered ? [
    { key: 'style', name: '款式', values: ['圆形', '方形'] },
    { key: 'size', name: '尺寸', values: ['大', '小'] },
  ] : [];
  const rows = (before: boolean) => [1, 2, 3, 4].map((skuId) => {
    const index = layered ? Math.floor((skuId - 1) / 2) : skuId - 1;
    const mediaId = deletion ? [11, 12, 13, 14][skuId - 1] : (before ? [11, 12, null, 14] : [21, 12, 23, null])[index];
    return {
      ...(deletion && !before && skuId === 1 ? { specRemoval: 'handled' } : {}),
      skuId, variantLabel: '规格' + skuId, stock: 6, costPrice: 100, displayMode: layered ? 'layered' : 'single',
      salesAttributes: layered ? { style: index === 0 ? '圆形' : '方形', size: skuId % 2 ? '大' : '小' } : {},
      specImage: mediaId == null ? undefined : {
        field: layered ? 'style' : 'specText', mediaId,
        resource: { available: true, url: '/api/open/media/history-' + mediaId },
      },
    };
  });
  const record = {
    id: 502, productId: 1, productName: '规格图片历史', operationType: 'UPDATE', operationSource: 'MANUAL',
    operatorName: '测试人员', operationSummary: '该商品销售规格已被修改',
    changeDetails: JSON.stringify({
      销售规格: { before: rows(true), after: rows(false), supplyEdit: true },
      规格维度: { before: dimensions, after: dimensions },
    }),
  };
  const path = '**/api/admin/' + kind + '-products/operation-logs';
  await page.route(path + '?*', route => route.fulfill({ json: { code: 0, data: { records: [record], total: 1 } } }));
  await page.route(path + '/502', route => route.fulfill({ json: { code: 0, data: record } }));
  await page.route('**/api/open/media/history-*', route => route.fulfill({ path: 'src/pages/store-services/default-image.png' }));
  await page.goto(productWarehouseUrl('/supply-chain/' + (kind === 'finished' ? 'finished-stock' : 'accessory') + '-management'));
  await page.getByRole('main').getByText('操作日志', { exact: true }).click();
  const log = page.getByRole('row').filter({ hasText: '规格图片历史' });
  await expect(log).toContainText('该商品销售规格已被修改');
  await log.getByText('详情', { exact: true }).click();
  const tables = page.locator('.sales-log-table');
  await expect(tables).toHaveCount(2);
  if (deletion) {
    for (const side of [0, 1]) {
      const table = tables.nth(side);
      await expect(table.locator('tbody tr')).toHaveCount(4);
      const first = table.locator('tbody tr').first().locator('td').first();
      const thumb = first.locator(side ? '.sales-value-deleted .spec-thumbnail' : '.sales-value-changed .spec-thumbnail');
      await expect(thumb.locator('img')).toHaveAttribute('src', '/api/open/media/history-11');
      await expect(table.locator('tbody tr').nth(1).locator('.spec-thumbnail img')).toHaveAttribute('src', '/api/open/media/history-12');
      await thumb.click();
      const preview = page.locator('.zdm-media-preview:visible');
      await expect(preview.locator('img')).toHaveAttribute('src', '/api/open/media/history-11');
      await preview.locator('.t-dialog__close').click();
      await expect(preview).toHaveCount(0);
    }
    return;
  }
  for (const [side, media] of [11, 21].entries()) {
    const table = tables.nth(side);
    await expect(table.locator('tbody tr')).toHaveCount(4);
    await expect(table.locator('.spec-thumbnail')).toHaveCount(layered ? 2 : 3);
    await expect(table.locator('.sales-value-changed')).toHaveCount(layered ? 1 : 3);
    await expect(table.locator('td:not(:first-child) .spec-thumbnail')).toHaveCount(0);
    const first = table.locator('tbody tr').first().locator('td').first();
    if (layered) await expect(first).toHaveAttribute('rowspan', '2');
    const thumb = first.locator('.sales-value-changed .spec-thumbnail');
    const url = '/api/open/media/history-' + media;
    await expect(thumb.locator('img')).toHaveAttribute('src', url);
    await thumb.click();
    const preview = page.locator('.zdm-media-preview:visible');
    await expect(preview.locator('img')).toHaveAttribute('src', url);
    await preview.locator('.t-dialog__close').click();
    await expect(preview).toHaveCount(0);
  }
}
