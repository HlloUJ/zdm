import { supplyRate } from '@/utils/supplyPrice';
import { guideAmount } from '@/utils/guidePrice';
import { isValidSpecPriceNumber } from '../management/priceValidation';
import type { BatchFillForm, SpecRow } from './finishedStockPageModel';

// The input accepts two decimal places. Keep the original four-place value per SKU until edited.
export function guideFields(coefficient?: number | null) {
  const display = coefficient == null ? '' : String(Number(coefficient.toFixed(2)));
  return {
    guideCoefficient: display,
    exactGuideCoefficient: coefficient != null && coefficient !== Number(display) ? coefficient : undefined,
  };
}

export function guideRate(row: SpecRow) {
  const exact = row.exactGuideCoefficient;
  const displayed = Number(row.guideCoefficient);
  return exact != null && Number(exact.toFixed(2)) === displayed ? exact : displayed;
}

export function batchGuideFields(row: SpecRow, input: BatchFillForm) {
  const cost = input.cost || row.cost;
  const manual = Boolean(input.guideCoefficient || input.guide);
  const ratio =
    input.guideCoefficient ||
    (input.guide && Number(cost) > 0 ? supplyRate(Number(input.guide), Number(cost)) : row.guideCoefficient);
  const rate = manual ? Number(ratio) : guideRate(row);
  return {
    guidePriceSource: manual ? ('manual' as const) : row.guidePriceSource,
    guideCoefficient: ratio,
    exactGuideCoefficient: manual ? undefined : row.exactGuideCoefficient,
    guide:
      input.guide ||
      ((input.cost || input.guideCoefficient) && isValidSpecPriceNumber(cost) && isValidSpecPriceNumber(ratio)
        ? guideAmount(Number(cost), rate).toFixed(2)
        : row.guide),
  };
}
