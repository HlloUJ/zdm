import { formatRatio, toNumber } from './slabPageMapping';
import type { SlabPayload } from '@/services/slabs';
import type { ProductForm, SlabItem } from './slabPageModel';

export { guideAmount } from '@/utils/guidePrice';

// The editor displays two decimal places, but persisted coefficients may have four.
export const guideCoefficient = (
  source: SlabItem['guidePriceSource'], ratio: string, price: string, saved: SlabItem, configured?: number,
) => {
  if (source === 'auto' && configured != null && formatRatio(configured) === formatRatio(toNumber(ratio))) {
    return configured;
  }
  if (saved.guidePriceCoefficient != null && formatRatio(saved.guidePriceCoefficient) === formatRatio(toNumber(ratio))
      && toNumber(saved.price.guide) === toNumber(price)) return saved.guidePriceCoefficient;
  return toNumber(ratio);
};

export function buildSlabPriceUpdate(
  editingItem: SlabItem,
  productForm: ProductForm,
  salesPriceRows: readonly { id: number }[],
  guidePriceSettingCoefficient?: number,
): SlabPayload {
  const cost = toNumber(productForm.cost);
  return {
    name: editingItem.name,
    serialNo: editingItem.code,
    status: editingItem.status,
    costPrice: cost,
    guidePrice: toNumber(productForm.guidePrice),
    guidePriceSource: productForm.guidePriceSource,
    guidePriceCoefficient: guideCoefficient(productForm.guidePriceSource, productForm.guideRatio,
      productForm.guidePrice, editingItem, guidePriceSettingCoefficient),
    markupPrices: salesPriceRows.map((item) => ({
      storeLevelId: item.id,
      priceCoefficient: Number(toNumber(productForm.markupPrices[item.id].ratio).toFixed(4)),
      costPrice: cost,
      price: toNumber(productForm.markupPrices[item.id].price),
      priceSource: productForm.markupPrices[item.id].priceSource,
      sourceConfigurationId: productForm.markupPrices[item.id].sourceConfigurationId,
    })),
  };
}
