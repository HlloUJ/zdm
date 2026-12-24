import { guideFields } from './finishedStockGuidePrice';
import type { FinishedProductPrice } from '@/services/finishedProducts';
import type { CatalogSpecTask } from '@/services/catalogSpecChanges';
import type { SpecMode, SpecRow, StockItem } from './finishedStockPageModel';

interface PriceLevel {
  id: number;
  configurationId?: number;
  priceCoefficient?: number;
}

export const useFinishedStockSpecRows = (
  createDraftId: () => number,
  getSpecMode: () => SpecMode,
  getGuideCoefficient: () => number | null | undefined,
  getPriceLevels: () => PriceLevel[],
) => {
  const createMarkupEditors = (prices: FinishedProductPrice[] = []) => {
    const existingById = new Map(prices.map((item) => [item.storeLevelId, item]));
    return Object.fromEntries(
      getPriceLevels().map((configuration) => {
        const existing = existingById.get(configuration.id);
        const coefficient = existing ? Number(existing.priceCoefficient) : configuration.priceCoefficient;
        return [
          configuration.id,
          {
            coefficient: coefficient == null ? '' : String(Number(coefficient.toFixed(2))),
            exactCoefficient: coefficient != null && coefficient !== Number(coefficient.toFixed(2)) ? coefficient : undefined,
            price: existing ? String(existing.price) : '',
            priceSource: existing ? (existing.priceSource ?? 'manual') : ('auto' as const),
            sourceConfigurationId:
              existing?.sourceConfigurationId ?? (existing ? undefined : configuration.configurationId),
          },
        ];
      }),
    );
  };
  const createBaseSpecRow = (partial: Partial<SpecRow>): SpecRow => ({
    id: createDraftId(),
    allowOversell: false,
    mode: getSpecMode(),
    specText: '',
    specImage: false,
    material: '',
    materialImage: false,
    length: '',
    lengthImage: false,
    color: '',
    colorImage: false,
    size: '',
    sizeImage: false,
    cost: '',
    ...guideFields(getGuideCoefficient()),
    guide: '',
    guidePriceSource: getGuideCoefficient() == null ? 'manual' : 'auto',
    quantity: null,
    markupPrices: createMarkupEditors(),
    ...partial,
  });
  const createEditSpecRows = (row: StockItem): SpecRow[] => {
    if (row.variants.length) {
      return row.variants.map((variant, index) => {
        const markupPrices = row.markupPrices?.filter((price) => price.skuId === variant.id) ?? [];
        const guidePrice = row.guidePrices?.find((price) => price.skuId === variant.id);
        return createBaseSpecRow({
          id: row.id * 100 + index + 1,
          mode: variant.displayMode,
          specText: variant.displayMode === 'single' ? variant.variantLabel : '',
          ...variant.salesAttributes,
          material: variant.material || '',
          length: variant.lengthValue || '',
          color: variant.color || '',
          size: variant.sizeValue || '',
          cost: String(variant.costPrice ?? guidePrice?.costPrice ?? markupPrices[0]?.costPrice ?? ''),
          ...guideFields(guidePrice?.priceCoefficient),
          guide: guidePrice == null ? '' : String(guidePrice.price),
          guidePriceSource: guidePrice
            ? (guidePrice.priceSource ?? 'manual')
            : getGuideCoefficient() == null
              ? 'manual'
              : 'auto',
          quantity: variant.stock,
          allowOversell: variant.allowOversell === true,
          skuId: variant.id,
          specGroupIds: variant.specGroupIds,
          specPhoto: variant.specImage ?? undefined,
          markupPrices: createMarkupEditors(markupPrices),
        });
      });
    }
    if (row.firstShelved) return [];
    return [
      createBaseSpecRow({
        id: row.id * 10 + 1,
        mode: 'single',
        specText: row.name,
        ...guideFields(),
        guide: row.guidePrice == null ? '' : String(row.guidePrice),
        quantity: row.stock,
        merchantCode: row.code,
      }),
    ];
  };
  const createHistoricalSpecRow = (task: CatalogSpecTask): SpecRow => {
    const snapshot = task.snapshot;
    const variant = snapshot?.variant;
    return createBaseSpecRow({
      ...variant?.salesAttributes,
      material: variant?.material ?? variant?.salesAttributes?.material ?? '',
      length: variant?.lengthValue ?? variant?.salesAttributes?.length ?? '',
      color: variant?.color ?? variant?.salesAttributes?.color ?? '',
      size: variant?.sizeValue ?? variant?.salesAttributes?.size ?? '',
      id: -task.skuId,
      skuId: task.skuId,
      specGroupIds: variant?.specGroupIds,
      specPhoto: variant?.specImage,
      specText: variant?.variantLabel ?? String(task.skuId),
      mode: variant?.displayMode ?? (snapshot?.dimensions?.length ? 'layered' : 'single'),
      cost: variant?.costPrice == null ? '' : String(variant.costPrice),
      quantity: variant?.stock ?? null,
      allowOversell: variant?.allowOversell === true,
      removedSpec: task,
    });
  };
  return { createMarkupEditors, createBaseSpecRow, createEditSpecRows, createHistoricalSpecRow };
};
