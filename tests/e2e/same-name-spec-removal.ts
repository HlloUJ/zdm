import { expect, type Locator, type Page } from '@playwright/test';

export function sameNameSpecRemovalFixture(sequential: boolean) {
  const removedValue = sequential ? '10062' : '10063';
  const survivingValue = sequential ? '10061' : removedValue;
  const specDimensions = [
    { key: 'attribute_2', name: '分组', values: ['选项1', '选项2'] },
    { key: 'attribute_3', name: '规格', values: [...new Set([survivingValue, removedValue])] },
  ];
  const variant = (id: number, group: string, value: string, costPrice: number) => ({
    id, variantLabel: group + ' / ' + value, displayMode: 'layered' as const, costPrice, stock: 1,
    salesAttributes: { attribute_2: group, attribute_3: value },
  });
  const variants = [variant(21, '选项1', survivingValue, 30), variant(22, '选项2', survivingValue, 30)];
  const removed = [variant(11, '选项1', removedValue, 15), variant(12, '选项2', removedValue, 15)]
    .map((row, index) => ({
      skuId: row.id, state: 'removed', handled: false, supplierRemoved: true,
      snapshot: { dimensions: specDimensions, variant: row, peerSkuIds: index === 0 ? (sequential ? [] : [12]) : [11] },
    }));
  return { variants, specDimensions, removed, survivingValue };
}

export async function expectSameNameRemovalKeepsOriginalRows(page: Page, survivingValue: string) {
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
  await expect(table.getByRole('cell', { name: survivingValue, exact: true })).toHaveCount(2);
}

export function recreatedSpecGroupFixture() {
  const { variants, specDimensions, removed } = sameNameSpecRemovalFixture(true);
  const active = variants.map((row, index) => ({
    ...row,
    specGroupIds: { attribute_2: index === 0 ? 'original-1' : 'recreated-2', attribute_3: 'original-10061' },
  }));
  const old = {
    ...removed[1].snapshot.variant, variantLabel: '选项2 / 10061',
    salesAttributes: { attribute_2: '选项2', attribute_3: '10061' },
    specGroupIds: { attribute_2: 'original-2', attribute_3: 'original-10061' },
  };
  return {
    variants: active, specDimensions, survivingValue: '10061',
    removed: [{ ...removed[1], snapshot: { dimensions: specDimensions, variant: old, peerSkuIds: [active[0].id] } }],
  };
}

export async function expectRecreatedSpecGroupRemoval(page: Page) {
  const table = page.locator('.inline-removed-spec-table');
  const historical = table.locator('tbody tr.supplier-removed');
  await expect(table.locator('tbody tr')).toHaveCount(3);
  await expect(historical).toHaveCount(1);
  await expect(table.getByRole('cell', { name: '选项2', exact: true })).toHaveCount(2);
  await historical.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await historical.hover();
  await page.getByRole('group', { name: '已删除规格操作' }).getByRole('button', { name: '删除', exact: true }).click();
  await expect(historical).toHaveCount(0);
  await expect(table.getByRole('cell', { name: '选项2', exact: true })).toHaveCount(1);
  await expect(table.getByRole('cell', { name: '10061', exact: true })).toHaveCount(2);
}
