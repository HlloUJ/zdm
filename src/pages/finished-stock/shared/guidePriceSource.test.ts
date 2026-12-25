import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import { batchGuideFields, guideRate } from './finishedStockGuidePrice';
import { useFinishedStockPriceEditor } from './finishedStockPriceEditor';
import { useFinishedStockSpecRows } from './finishedStockSpecRows';
import { buildFinishedOperationsPricePayload } from './finishedStockPayload';
import type { BatchFillForm, StockItem } from './finishedStockPageModel';

describe('one guide source per SKU without store-level dimensions', () => {
  const rows = (coefficient?: number) =>
    useFinishedStockSpecRows(
      () => 1,
      () => 'single',
      () => coefficient,
      () => [],
    );
  it('defaults new rows by configuration and keeps stored manual and legacy modes', () => {
    expect(rows(2).createBaseSpecRow({}).guidePriceSource).toBe('auto');
    expect(rows().createBaseSpecRow({}).guidePriceSource).toBe('manual');
    const product = {
      id: 1,
      variants: [{ id: 10, displayMode: 'single', stock: 1, costPrice: 10 }],
      guidePrices: [{ skuId: 10, priceCoefficient: 3, price: 30 }],
    } as unknown as StockItem;
    const legacy = rows(2).createEditSpecRows(product)[0]!;
    expect(legacy).toMatchObject({ guidePriceSource: 'manual', guideCoefficient: '3', guide: '30' });
    const payload = buildFinishedOperationsPricePayload({
      name: '商品',
      status: 'warehouse',
      specRows: [legacy],
      priceLevels: [],
      variantLabel: () => '规格',
    });
    expect(payload.guidePrices).toEqual([
      { skuId: 10, variantLabel: '规格', costPrice: 10, priceCoefficient: 3, price: 30, priceSource: 'manual' },
    ]);
    expect(payload.markupPrices).toEqual([]);
  });
  it('switching to manual retains amounts and switching back uses current configuration for this SKU only', () => {
    const editor = useFinishedStockPriceEditor(
      () => [],
      {} as BatchFillForm,
      ref({}),
      () => 4,
    );
    const first = rows(2).createBaseSpecRow({ cost: '10', guideCoefficient: '2', guide: '20' });
    const second = rows(2).createBaseSpecRow({
      cost: '20',
      guideCoefficient: '3',
      guide: '60',
      guidePriceSource: 'manual',
    });
    editor.toggleGuidePriceSource(first);
    expect(first).toMatchObject({ guidePriceSource: 'manual', guideCoefficient: '2', guide: '20' });
    editor.toggleGuidePriceSource(first);
    expect(first).toMatchObject({ guidePriceSource: 'auto', guideCoefficient: '4', guide: '40.00' });
    expect(second).toMatchObject({ guidePriceSource: 'manual', guideCoefficient: '3', guide: '60' });
    editor.markGuidePriceManual(first);
    expect(first.guidePriceSource).toBe('manual');
  });
  it('rounds half cents like slabs for cost, single and batch coefficient edits', () => {
    const form = { cost: '4.50' } as BatchFillForm;
    const editor = useFinishedStockPriceEditor(() => [], form, ref({}));
    const row = rows(1.01).createBaseSpecRow({});
    editor.handleSpecCostChange(row, '4.50');
    expect(row.guide).toBe('4.55');
    editor.handleSpecCoefficientChange(row, 'guideCoefficient', 'guide', '2.5');
    editor.handleSpecCostChange(row, '10.25');
    expect(row.guide).toBe('25.63');
    editor.handleBatchCoefficientChange('guideCoefficient', 'guide', '1.01');
    expect(form.guide).toBe('4.55');
    expect(batchGuideFields(row, { guideCoefficient: '2.5' } as BatchFillForm))
      .toMatchObject({ guide: '25.63', guidePriceSource: 'manual' });
    editor.handleSpecCostChange(row, '0');
    expect(row.guide).toBe('0.00');
  });
  it('retains the configured precision per SKU until a manual edit and restores it on follow', () => {
    const editor = useFinishedStockPriceEditor(() => [], {} as BatchFillForm, ref({}), () => 1.2345);
    const row = rows(1.2345).createBaseSpecRow({});
    editor.handleSpecCostChange(row, '100');
    expect(row).toMatchObject({ guideCoefficient: '1.23', guide: '123.45' });
    editor.toggleGuidePriceSource(row);
    expect(guideRate(row)).toBe(1.2345);
    expect(batchGuideFields(row, { cost: '200' } as BatchFillForm).guide).toBe('246.90');
    const batch = batchGuideFields(row, { guideCoefficient: '1.23' } as BatchFillForm);
    expect(batch.guide).toBe('123.00');
    expect(guideRate({ ...row, ...batch })).toBe(1.23);
    editor.handleSpecPriceChange(row, 'guide', 'guideCoefficient', '123.00');
    editor.markGuidePriceManual(row);
    expect(guideRate(row)).toBe(1.23);
    editor.toggleGuidePriceSource(row);
    expect(row).toMatchObject({ guidePriceSource: 'auto', guide: '123.45' });
    expect(guideRate(row)).toBe(1.2345);
  });
  it('recalculates configured and manual prices for a changed cost without filling a missing cost with zero', () => {
    const levels = () => [{ id: 1, configurationId: 12, priceCoefficient: 1.2345 }, { id: 2 }];
    const row = useFinishedStockSpecRows(() => 1, () => 'single', () => 2, levels).createBaseSpecRow({});
    const editor = useFinishedStockPriceEditor(levels, {} as BatchFillForm, ref({}), () => 2);
    Object.assign(row, { guidePriceSource: 'manual', guideCoefficient: '3' });
    Object.assign(row.markupPrices[1], { priceSource: 'manual', coefficient: '4' });
    Object.assign(row.markupPrices[2], { priceSource: 'manual', coefficient: '1.5' });
    editor.handleSpecCostChange(row, '100');
    expect(row).toMatchObject({ guidePriceSource: 'auto', guide: '200.00' });
    expect(row.markupPrices[1]).toMatchObject({ priceSource: 'auto', price: '123.45', sourceConfigurationId: 12 });
    expect(row.markupPrices[2]).toMatchObject({ priceSource: 'manual', price: '150.00' });
    editor.handleSpecCostChange(row, '');
    expect([row.guide, row.markupPrices[1].price, row.markupPrices[2].price]).toEqual(['', '', '']);
    editor.handleSpecCostChange(row, '0');
    expect([row.guide, row.markupPrices[1].price, row.markupPrices[2].price]).toEqual(['0.00', '0.00', '0.00']);
  });
  it('does not manufacture a follow coefficient without configuration', () => {
    const editor = useFinishedStockPriceEditor(() => [], {} as BatchFillForm, ref({}));
    const row = rows().createBaseSpecRow({ cost: '10', guideCoefficient: '3', guide: '30' });
    editor.toggleGuidePriceSource(row);
    expect(row).toMatchObject({ guidePriceSource: 'manual', guideCoefficient: '3', guide: '30' });
  });
});
