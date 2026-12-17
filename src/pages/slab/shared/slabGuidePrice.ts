import { formatRatio, toNumber } from './slabPageMapping';
import type { SlabItem } from './slabPageModel';

// Match decimal HALF_UP on the server, including half-cent results such as 10.25 × 2.5.
export const guideAmount = (cost: number, coefficient: number) =>
  Math.round((Math.round(cost * 100) * Math.round(coefficient * 10000)) / 10000) / 100;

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
