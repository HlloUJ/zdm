import { formatRatio, toNumber } from './slabPageMapping';
import type { SlabItem } from './slabPageModel';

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
