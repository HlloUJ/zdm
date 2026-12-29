import { describe, expect, it } from 'vitest';
import type { SlabItem } from '../shared/slabPageModel';
import { area, dimensions, fill, issue, missing, photo, priceChanges, restoreBlank, sheetRow, toggleSource } from './sheet-data';

const tiers = [
  { key: 'a', id: 1, name: 'A级', configurationId: 31, priceCoefficient: 1.2345 },
  { key: 'b', id: 2, name: 'B级' },
];
const product = {
  id: 6, price: { cost: '1300', guide: '' }, scanImageUrl: 'scan.png',
  lengthMm: 3050, widthMm: 1750, thicknessMm: 20,
  markupPrices: [{ storeLevelId: 2, price: 1950, priceCoefficient: 1.5, costPrice: 1300, priceSource: 'auto' }],
} as SlabItem;

describe('大板定价表', () => {
  it('只写有变化的门店价，按已保存值筛选，指导价缺失单独处理', () => {
    const row = sheetRow(product, tiers);
    fill(row, 'a', 'amount', '1500.00');
    expect(missing(row, tiers)).toBe(true);
    const changes = priceChanges(row, tiers);
    expect(changes).toEqual({ costPrice: 1300, markupPrices: [
      { storeLevelId: 1, costPrice: 1300, price: 1500, priceCoefficient: 1.15, priceSource: 'manual' },
    ] });
    const updated = sheetRow({ ...product, markupPrices: [...product.markupPrices!, ...changes!.markupPrices!] }, tiers);
    expect(missing(updated, tiers)).toBe(false);
    expect(priceChanges(updated, tiers)).toBeUndefined();
    fill(updated, 'guide', 'amount', '0.00');
    expect(priceChanges(updated, tiers)).toEqual({ costPrice: 1300, guidePrice: 0, guidePriceCoefficient: 0, guidePriceSource: 'manual' });
  });
  it('清空不删除，跟随用原精度，手工按系数重算', () => {
    const row = sheetRow(product, tiers);
    fill(row, 'b', 'amount', '');
    restoreBlank(row, 'b');
    expect(priceChanges(row, tiers)).toBeUndefined();
    toggleSource(row, 'a', tiers[0].priceCoefficient);
    expect(priceChanges(row, tiers)?.markupPrices).toMatchObject([
      { priceSource: 'auto', priceCoefficient: 1.2345, price: 1604.85, sourceConfigurationId: 31 },
    ]);
    fill(row, 'a', 'rate', '1.20');
    expect(priceChanges(row, tiers)?.markupPrices![0]).toMatchObject({ priceSource: 'manual', price: 1560 });
    expect(priceChanges(row, tiers)?.markupPrices![0].sourceConfigurationId).toBeUndefined();
    fill(row, 'a', 'rate', '0.00');
    expect(issue(row, 'a')).toContain('大于0');
  });
  it('零成本与无成本分开，不能在缺少成本时定价', () => {
    const zero = sheetRow({ ...product, price: { cost: '0', guide: '' } }, tiers);
    fill(zero, 'a', 'rate', '1.10');
    expect(issue(zero, 'a')).toBe('');
    expect(priceChanges(zero, tiers)?.markupPrices![0].price).toBe(0);
    fill(zero, 'guide', 'amount', '1.00');
    expect(issue(zero, 'guide')).toContain('只能为零');
    const noCost = sheetRow({ ...product, price: { cost: '', guide: '' } }, tiers);
    toggleSource(noCost, 'guide', 2);
    fill(noCost, 'a', 'rate', '1.50');
    expect(priceChanges(noCost, tiers)).toBeUndefined();
  });
  it('使用大板尺寸和面积，主图缺失时改用扫描图', () => {
    expect(dimensions(product)).toBe('3050 × 1750 × 20 mm');
    expect(area(product)).toBe('5.34 ㎡');
    expect(photo(product)).toEqual({ title: '扫描图', url: 'scan.png' });
    expect(photo({ ...product, image: 'main.png' }).title).toBe('1:1主图');
  });
});
