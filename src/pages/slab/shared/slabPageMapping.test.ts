import { describe, expect, it, vi } from 'vitest';
import { buildSlabPriceRows, buildSlabSalesPriceRows } from './slabPriceRows';
import { makeProductForm, type SlabItem } from './slabPageModel';
import { fillSlabProductForm, toSlabPayload } from './slabPageMapping';

const item = {
  id: 7,
  name: '测试大板',
  code: 'SLAB-7',
  image: '',
  size: '',
  origin: '',
  texture: '',
  color: '',
  grade: '',
  store: '-',
  tenant: '测试供应商',
  publisherType: '平台发布',
  createdByName: '',
  createdAt: '',
  variety: '',
  sku: '',
  supplierId: 2,
  status: 'warehouse',
  stock: 3,
  price: { cost: '1,000', guide: '1500', level1: '', level2: '', level3: '' },
  offShelfRecords: [],
} satisfies SlabItem;

describe('shared slab page mapping', () => {
  it('停用级别和旧配置的零值仍可参与跟随定价', () => {
    const levels = [{ id: 1, label: '原级别', status: 'disabled' as const }];
    const configs = [{ id: 8, storeLevelId: 1, name: '原级别', status: 'disabled' as const, priceCoefficient: 0, sortOrder: 1 }];
    expect(buildSlabSalesPriceRows(null, [], levels, configs)).toMatchObject([
      { priceCoefficient: 0, priceSource: 'auto', sourceConfigurationId: 8 },
    ]);
    expect(buildSlabPriceRows(item, 'edit', levels, configs)[2]).toMatchObject({
      ratio: '0.00', priceSource: 'auto', sourceConfigurationId: 8,
    });
  });

  it('未定价级别默认跟随并留空，已有手工价格不变', () => {
    const levels = [
      { id: 1, label: '已有', status: 'enabled' as const },
      { id: 2, label: '新增', status: 'enabled' as const },
    ];
    const row: SlabItem = {
      ...item,
      markupPrices: [{ storeLevelId: 1, priceCoefficient: 1.2, costPrice: 1000, price: 1200, priceSource: 'manual' }],
    };
    for (const mode of ['edit', 'detail'] as const) {
      expect(buildSlabPriceRows(row, mode, levels, []).slice(2)).toMatchObject([
        { priceSource: 'manual', price: '1200' },
        { priceSource: 'auto', ratio: '', price: '' },
      ]);
    }
    expect(buildSlabSalesPriceRows(row.id, [row], levels, [])).toMatchObject([
      { priceSource: 'manual', priceCoefficient: 1.2 },
      { priceSource: 'auto', priceCoefficient: undefined },
    ]);
  });

  it('keeps warehouse omission and numeric price conversion in payloads', () => {
    expect(toSlabPayload(item)).toMatchObject({
      name: '测试大板',
      serialNo: 'SLAB-7',
      warehouse: undefined,
      costPrice: 1000,
      guidePrice: 1500,
      status: 'warehouse',
    });
    expect(toSlabPayload(item, { store: '成品仓' }).warehouse).toBe('成品仓');
  });

  it('fills the edit form and passes saved prices to the editor initializer', () => {
    const form = makeProductForm();
    const initializePrices = vi.fn();
    fillSlabProductForm(item, form, initializePrices);

    expect(form).toMatchObject({ supplier: '测试供应商', cost: '1,000', stock: '3', guideRatio: '1.50' });
    expect(initializePrices).toHaveBeenCalledWith(undefined);
  });
});
