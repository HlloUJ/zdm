import { expect, type Locator, type Page } from '@playwright/test';

export function sameNameSpecRemovalFixture() {
  const specDimensions = [
    { key: 'attribute_2', name: '分组', values: ['选项1', '选项2'] },
    { key: 'attribute_3', name: '规格', values: ['10063'] },
  ];
  const variant = (id: number, group: string, costPrice: number) => ({
    id, variantLabel: group + ' / 10063', displayMode: 'layered' as const, costPrice, stock: 1,
    salesAttributes: { attribute_2: group, attribute_3: '10063' },
  });
  const variants = [variant(21, '选项1', 30), variant(22, '选项2', 30)];
  const removed = [variant(11, '选项1', 15), variant(12, '选项2', 15)].map((row, index) => ({
    skuId: row.id, state: 'removed', handled: false, supplierRemoved: true,
    snapshot: { dimensions: specDimensions, variant: row, peerSkuIds: [index === 0 ? 12 : 11] },
  }));
  return { variants, specDimensions, removed };
}

export async function expectSameNameRemovalKeepsOriginalRows(page: Page) {
  const table = page.locator('.inline-removed-spec-table');
  const historical = table.locator('tbody tr.supplier-removed');
  const stageRemoval = async (row: Locator) => {
    await row.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await row.hover();
    await page.getByRole('group', { name: '已删除规格操作' }).getByRole('button', { name: '删除', exact: true }).click();
  };
  await expect(historical).toHaveCount(2);
  await stageRemoval(historical.first());
  await expect(table.locator('tbody tr')).toHaveCount(4);
  await expect(historical.first().getByText('已删除', { exact: true })).toBeVisible();
  await expect(historical.last().getByText('已删除', { exact: true })).toHaveCount(0);

  await stageRemoval(historical.last());
  await expect(historical).toHaveCount(0);
  await expect(table.getByRole('cell', { name: '10063', exact: true })).toHaveCount(2);
}
