import { describe, expect, it, vi } from 'vitest';
import { buildSlabPriceRows, buildSlabSalesPriceRows } from './slabPriceRows';
import { filterSlabItems } from './slabListFilter';
import { makeFilterState, makeProductForm, type SlabItem } from './slabPageModel';
import { buildSlabPriceUpdate, guideAmount, guideCoefficient } from './slabGuidePrice';
import { fillSlabProductForm } from './slabPageMapping';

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
  price: { cost: '1,000', guide: '1500' },
  offShelfRecords: [],
} satisfies SlabItem;

describe('shared slab page mapping', () => {
  it('按荒料编号筛选同料大板，保留独立商品并与编号、页签组合查询', () => {
    const rows: SlabItem[] = [
      { ...item, blockNo: 'HL-312', stock: 1 },
      { ...item, id: 8, code: 'SLAB-8', blockNo: 'HL-312', stock: 1 },
      { ...item, id: 9, blockNo: 'HL-312', stock: 0, status: 'soldOut' },
      { ...item, id: 10, stock: 1 },
    ];
    const filter = { ...makeFilterState(), blockNo: ' hl-31 ' };
    expect(filterSlabItems(rows, 'all', filter).map((r) => r.id)).toEqual([7, 8]);
    expect(filterSlabItems(rows, 'warehouse', { ...filter, keyword: 'SLAB-8' })).toEqual([rows[1]]);
    expect(filterSlabItems(rows, 'soldOut', filter)).toEqual([rows[2]]);
    expect(filterSlabItems(rows, 'all', makeFilterState())).toHaveLength(3);
    const form = makeProductForm();
    expect(form).toMatchObject({ stock: '1', blockNo: '' });
    fillSlabProductForm(rows[0], form, vi.fn());
    expect(form.blockNo).toBe('HL-312');
    fillSlabProductForm(rows[3], form, vi.fn());
    expect(form.blockNo).toBe('');
  });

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

  it('编辑和详情保留指导价来源，旧记录默认手工', () => {
    for (const source of ['auto', 'manual', undefined] as const) {
      const row = { ...item, guidePriceSource: source };
      const form = makeProductForm();
      fillSlabProductForm(row, form, vi.fn());
      expect(form.guidePriceSource).toBe(source ?? 'manual');
      for (const mode of ['edit', 'detail'] as const) {
        const guide = buildSlabPriceRows(row, mode, [], [])[1]!;
        expect(guide.priceSource).toBe(source ?? 'manual');
        expect(buildSlabPriceUpdate(row, form, []).guidePriceSource).toBe(source ?? 'manual');
      }
    }
  });

  it('保留未编辑的四位系数，恢复跟随按原始配置四舍五入到分', () => {
    const row = { ...item, guidePriceCoefficient: 1.5001, price: { ...item.price, guide: '1500.10' } };
    expect(guideCoefficient('manual', '1.50', '1500.10', row, 2)).toBe(1.5001);
    expect(guideCoefficient('auto', '1.50', '1500.30', row, 1.5003)).toBe(1.5003);
    expect(guideAmount(10.25, 2.5)).toBe(25.63);
  });

  it('运营仅提交编辑的价格，不覆盖仓库、库存和供应链商品字段', () => {
    const form = makeProductForm();
    fillSlabProductForm(item, form, vi.fn());
    form.markupPrices = {
      9: { ratio: '1.2345', price: '1234.50', priceSource: 'auto', sourceConfigurationId: 5 },
      42: { ratio: '0', price: '0', priceSource: 'manual' },
    };
    for (const store of ['-', '成品仓']) {
      expect(buildSlabPriceUpdate({ ...item, store }, form, [{ id: 42 }, { id: 9 }])).toStrictEqual({
        name: '测试大板', serialNo: 'SLAB-7', status: 'warehouse',
        costPrice: 1000, guidePrice: 1500, guidePriceCoefficient: 1.5, guidePriceSource: 'manual',
        markupPrices: [
          { storeLevelId: 42, priceCoefficient: 0, costPrice: 1000, price: 0, priceSource: 'manual', sourceConfigurationId: undefined },
          { storeLevelId: 9, priceCoefficient: 1.2345, costPrice: 1000, price: 1234.5, priceSource: 'auto', sourceConfigurationId: 5 },
        ],
      });
    }
  });

  it('fills the edit form and passes saved prices to the editor initializer', () => {
    const form = makeProductForm();
    const initializePrices = vi.fn();
    fillSlabProductForm(item, form, initializePrices);

    expect(form).toMatchObject({ supplier: '测试供应商', cost: '1,000', stock: '3', guideRatio: '1.50' });
    expect(initializePrices).toHaveBeenCalledWith(undefined);
  });
});
