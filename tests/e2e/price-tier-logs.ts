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
  if (!slab) {
    const both = (value: unknown) => ({ before: value, after: value });
    const names = ['共享一', '共享二', '共享三', '专属一', '专属二', '专属三'];
    const keys = names.map((_, i) => 'attribute_' + (i + 1));
    const details = {
      销售规格: both(variants.map((row, i) => ({
        ...row, displayMode: 'layered', costPrice: 20000, stock: 5,
        salesAttributes: Object.fromEntries(keys.map((key, j) => [key, names[j] + (i + 1)])),
      }))),
      规格维度: both(keys.slice(0, 2).map((key, i) => ({ key, name: names[i], values: [names[i] + 1, names[i] + 2] }))),
      销售属性名称: both(Object.fromEntries(keys.map((key, i) => [key, names[i]]))),
      字段顺序: both({ sales: [...keys.slice(0, 2), ...keys.slice(2).reverse()] }),
      指导价: both(variants.map(({ skuId }) => ({ skuId, priceCoefficient: 5, price: 100000, priceSource: 'auto' }))),
    };
    const removal = JSON.parse(records[2].changeDetails);
    const before = removal.层级价格.before;
    const after = before.map((row: typeof empty & { skuId: number }) =>
      row.storeLevelId === 5 && row.skuId === 12 ? { ...row, priceCoefficient: 2.2, price: 44000 } : row);
    records.push(
      { ...records[2], id: 4, operationSummary: '修改价格', changeDetails: JSON.stringify({ ...details, 层级价格: { before, after } }) },
      { ...records[2], id: 5, changeDetails: JSON.stringify({ ...details, 层级价格: removal.层级价格 }) },
    );
  }
  const addition = record(records.length + 1, true, true);
  const data = JSON.parse(addition.changeDetails);
  const savedTiers = (slab ? data.价格层级 : data.层级价格).after.flatMap((row: typeof empty) => [
    { ...row, storeLevelId: 4, storeLevelName: '当时的华东店', priceCoefficient: 1.5, price: 150 },
    row,
    { ...row, storeLevelId: 6, storeLevelName: '当时的华中店', priceCoefficient: 2, price: 200 },
  ]);
  data.新增级别价格快照 = { after: { tiers: savedTiers, costPrice: 100, guidePrice: 300, guidePriceCoefficient: 3 } };
  if (!slab) {
    const guides = variants.map(({ skuId }) => ({ skuId, priceCoefficient: 3, price: 300 }));
    data.指导价 = { before: guides, after: guides };
  }
  records.push({ ...addition, changeDetails: JSON.stringify(data) });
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
  await drawer.locator('tbody tr').last().getByText('详情', { exact: true }).click();
  const snapshot = dialog.locator(slab ? '.operation-log-detail__prices' : '.sales-log-table');
  await expect(snapshot).toHaveCount(1);
  await expect(dialog).not.toContainText('修改前');
  await expect(dialog).not.toContainText('修改后');
  await expect(snapshot).toContainText('当时的华东店');
  await expect(snapshot).toContainText('当时的华中店');
  await expect(snapshot).toContainText('300.00');
  await expect(snapshot).toContainText('150.00');
  await expect(snapshot).toContainText('200.00');
  await expect(snapshot.locator('.t-tag')).toHaveText('华南中心店（新增）');
  if (slab) {
    const added = snapshot.locator('tbody tr').filter({ hasText: '华南中心店（新增）' });
    await expect(added).toContainText('0.00');
    await expect(added.locator('.price-source-badge')).toHaveText('手');
  } else {
    await expect(snapshot.locator('tbody tr')).toHaveCount(2);
    await expect(snapshot.locator('.sales-value-added')).toHaveCount(2);
    await expect(snapshot.locator('.sales-value-added').first()).toContainText('价格：0.00');
    await expect(snapshot.locator('.sales-value-added').last()).toContainText('价格：-');
    await expect(snapshot.locator('.sales-value-changed, .sales-tier-deleted')).toHaveCount(0);
  }
  await dialog.getByRole('button', { name: '关闭', exact: true }).last().click();
  await expect(dialog).not.toBeVisible();
  if (slab) return;
  for (const index of [3, 4]) {
    await drawer.locator('tbody tr').nth(index).getByText('详情', { exact: true }).click();
    for (const side of ['before', 'after']) {
      const table = dialog.locator('.change-side--' + side);
      await expect(table.getByRole('columnheader')).toHaveText([
        '共享一', '共享二', '成本价', '指导价', '华东中心店', '华南中心店', '华中中心店', '数量', '专属三', '专属二', '专属一', '共享三',
      ]);
      await expect(table.getByText('价格：100000.00', { exact: true })).toHaveCount(2);
      await expect(table.getByText('系数：5.00', { exact: true })).toHaveCount(2);
      await expect(table).toContainText('专属三1');
      await expect(table).toContainText('共享三2');
      const changed = table.locator('.sales-value-changed');
      await expect(changed).toHaveCount(index === 3 ? 1 : 0);
      if (index === 3) await expect(changed).toContainText(side === 'before' ? '价格：-' : '价格：44000.00');
      await expect(table.locator('.sales-tier-deleted')).toHaveCount(index === 4 && side === 'after' ? 2 : 0);
    }
    await dialog.getByRole('button', { name: '关闭', exact: true }).last().click();
    await expect(dialog).not.toBeVisible();
  }
}
