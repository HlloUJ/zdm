import { describe, expect, it } from 'vitest';
import type { StockItem } from '../shared/finishedStockPageModel';
import { categoryFields, changed, fill, issue, missing, picture, priceChanges, productCover, restoreBlank, sheetRows, toggleSource } from './sheet-data';

const levels = [
  { id: 1, key: 'level_1', name: '一级', configurationId: 101, priceCoefficient: 1.5 },
  { id: 2, key: 'level_2', name: '二级' },
];
function item(id: number): StockItem {
  const other = { displayMode: 'layered', stock: 1, costPrice: 1300 } as const;
  const variants: Array<StockItem['variants'][number] & { createdAt: string }> = [
    { id: id * 10 + 2, variantLabel: '小', ...other, createdAt: '2026-01-01', salesAttributes: { size: '小' } },
    { id: id * 10 + 1, variantLabel: '大', ...other, createdAt: '2026-02-01',
      salesAttributes: { size: '大', attribute_2: '0', attribute_3: '室内' },
      specImage: { url: 'sku', mediaId: 1, field: 'size' } },
  ];
  return {
    id, createdByName: '供货员', code: 'SKU-' + id, stock: 2, publisherType: '平台发布',
    priceRange: '', status: 'warehouse', detail: '', name: '桌子', category: '客厅', image: 'cover', specRevision: 7,
    createdAt: id === 1 ? '2026-10-02' : '2026-10-01',
    attributes: [{ attributeId: 5, attributeName: '材质', value: '大理石' }],
    specDimensions: [{ key: 'size', name: '尺寸', values: ['大', '小'] }],
    attributeDisplayOrder: { product: [], sales: ['size', 'attribute_3', 'attribute_2'] },
    variants,
    markupPrices: [{ storeLevelId: 1, skuId: id * 10 + 1, price: 1604.85, priceCoefficient: 1.2345, priceSource: 'manual', costPrice: 1300 }],
  };
}
describe('07 supply pricing', () => {
  it('uses the product cover for every row while keeping SKU photos in details', () => {
    const product = item(1);
    const rows = sheetRows([product], levels);
    expect(rows.map(row => productCover(row.product))).toEqual(['cover', 'cover']);
    product.image = '';
    expect(productCover(product)).toBe('');
    product.mainImageUrls = ['first', 'second'];
    expect(productCover(product)).toBe('first');
    expect(rows.map(picture)).toEqual(['sku', 'first']);
  });
  it('sorts both levels by creation, chooses one photo and excludes only the actual dimensions', () => {
    const rows = sheetRows([item(2), item(1)], levels);
    expect(rows.map(row => row.sku.id)).toEqual([11,12,21,22]);
    expect(rows.map(picture)).toEqual(['sku','cover','sku','cover']);
    const fields = categoryFields(rows[0], { attribute_2: '孔数', attribute_3: '位置' });
    expect(fields.dimensions).toEqual([{ label: '尺寸', value: '大' }]);
    expect(fields.sales).toEqual([{ label: '位置', value: '室内' }, { label: '孔数', value: '0' }]);
    expect(rows[0].product.category).toBe('客厅');
    expect(fields.basic).toEqual([{ label: '材质', value: '大理石' }]);
    expect(categoryFields(rows[1], {}).sales).toEqual([]);
  });
  it('keeps original rates untouched and applies the configured rate only on request', () => {
    const [row] = sheetRows([item(1)], levels);
    expect(row.prices.level_1.rate).toBe('1.2345');
    expect(missing(row, levels.slice(0, 1))).toBe(false);
    toggleSource(row, 'level_1', 1.5);
    expect(row.prices.level_1).toEqual({ source: 'auto', rate: '1.5', amount: '1950.00' });
    toggleSource(row, 'level_1');
    expect(row.prices.level_1.source).toBe('manual');
    toggleSource(row, 'guide', 3);
    expect(row.prices.guide.amount).toBe('3900.00');
    fill(row, 'guide', 'amount', '');
    restoreBlank(row, 'guide');
    expect(changed(row, 'guide')).toBe(false);
  });
  it('submits exact pairs by product, retains explicit zero and never sends cleared or untouched prices', () => {
    const rows = sheetRows([item(1), item(2)], levels);
    fill(rows[0], 'level_1', 'amount', '');
    restoreBlank(rows[0], 'level_1');
    fill(rows[0], 'level_2', 'amount', '1500.00');
    fill(rows[1], 'level_1', 'rate', '1.40');
    fill(rows[2], 'guide', 'amount', '0.00');
    const requests = priceChanges(rows, levels);
    expect(requests.size).toBe(2);
    expect(requests.get(1)).toMatchObject({ expectedSpecRevision: 7, guidePrices: [], markupPrices: [
      { skuId: 11, storeLevelId: 2, priceCoefficient: 1.15, price: 1500 },
      { skuId: 12, storeLevelId: 1, priceCoefficient: 1.4, price: 1820 },
    ] });
    expect(requests.get(2)).toMatchObject({ guidePrices: [{ skuId: 21, priceCoefficient: 0, price: 0 }], markupPrices: [] });
    expect(missing(rows[0], levels)).toBe(true);
  });
  it('does not fabricate prices without cost or when a zero cost cannot yield the specified amount', () => {
    const [row] = sheetRows([item(1)], levels);
    row.sku.costPrice = undefined;
    fill(row, 'level_1', 'amount', '0.00');
    toggleSource(row, 'guide', 2);
    expect(priceChanges([row], levels).size).toBe(0);
    row.sku.costPrice = 0;
    fill(row, 'guide', 'amount', '12.00');
    expect(issue(row, 'guide')).toContain('成本价为零');
    fill(row, 'guide', 'amount', '0.00');
    expect(issue(row, 'guide')).toBe('');
  });
});
