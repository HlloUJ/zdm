import type { PrimaryTableCol } from 'tdesign-vue-next';
import type { CenterDetail, CenterProduct } from '../../src/services/storeSelectionCenter';
import { selectionSalesModel as buildSalesModel } from '../../src/pages/selection-center/selectionDetailModel';
import { formatAmount, missingPriceText, money } from './fixtures';

export { selectionLabel } from '../../src/services/storeSelectionCenter';
export { selectionAttributes } from '../../src/pages/selection-center/selectionDetailModel';

export function centerPrice({ priceMin, priceMax }: Pick<CenterProduct, 'priceMin' | 'priceMax'>) {
  return priceMin == null || priceMax == null ? missingPriceText : formatAmount(priceMin, priceMax, ' – ');
}

export function selectionSalesModel(info: CenterDetail['information']) {
  const model = buildSalesModel(info);
  const unitPrices = new Map(info.skus.map(sku => [sku.skuId, sku.partnerPrice]));
  const columns: PrimaryTableCol[] = model.columns.map(column => column.colKey !== 'price' ? column : {
    ...column,
    cell(h, { row }) {
      const amount = unitPrices.get(row.skuId);
      return amount == null ? h('span', { class: 'bh-warning-text' }, money(null)) : '¥ ' + formatAmount(amount);
    },
  });
  return { ...model, columns };
}
