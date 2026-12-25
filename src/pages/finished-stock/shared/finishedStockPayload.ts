import { guideRate } from './finishedStockGuidePrice';
import { templateAttributeValue } from './finishedStockAttributeValidation';
import type { FinishedProductPayload, FinishedSpecDimension } from '@/services/finishedProducts';
import type { ProductForm, SpecMode, SpecRow, StockItem } from './finishedStockPageModel';

interface AttributeField {
  key: string;
  attributeId: number;
  label: string;
  valueType?: string;
}

interface ProductPayloadContext {
  previousProduct?: StockItem;
  originalSpecRows?: readonly SpecRow[];
  totalStock: number;
  form: ProductForm;
  specRows: SpecRow[];
  categoryId?: number;
  supplierId?: number;
  mainImageMediaId: number;
  mainImageMediaIds: number[];
  videoMediaId: number;
  attributeFields: AttributeField[];
  salesAttributeFields: AttributeField[];
  specMode: SpecMode;
  specDimensions: FinishedSpecDimension[];
  variantLabel: (row: SpecRow) => string;
  removalPeerSkuIds?: (row: SpecRow) => number[];
  deletedSpecDrafts?: {
    row: SpecRow;
    dimensionKeys: string[];
    peerVariantIndexes: number[];
    firstGroupVariantIndexes?: number[];
  }[];
}

export const buildFinishedProductPayload = (context: ProductPayloadContext): Omit<FinishedProductPayload, 'status'> => {
  const hadSpecImages = context.previousProduct?.variants.some((variant) => variant.specImage);
  const stock = context.totalStock || Number(context.form.totalStock || 0);
  const guidePrice = Number(context.specRows[0]?.guide || 0);
  const deletedSpecDrafts = context.deletedSpecDrafts?.map(({ row, dimensionKeys, peerVariantIndexes, firstGroupVariantIndexes }) => ({
    variantLabel: row.mode === 'single' ? row.specText.trim()
      : dimensionKeys.map((key) => String(row[key] ?? '').trim()).filter(Boolean).join(' / '),
    displayMode: row.mode,
    ...(row.specPhoto ? { specImage: { field: row.specPhoto.field, mediaId: row.specPhoto.mediaId } } : {}),
    ...(row.mode === 'layered' && row.specGroupIds ? { specGroupIds: row.specGroupIds } : {}),
    salesAttributes: Object.fromEntries(context.salesAttributeFields.map((field) => [
      field.key,
      templateAttributeValue(dimensionKeys.includes(field.key) ? { ...field, valueType: 'text' } : field, row[field.key]),
    ])),
    material: row.material || undefined,
    lengthValue: row.length || undefined,
    color: row.color || undefined,
    sizeValue: row.size || undefined,
    costPrice: row.cost.trim() === '' ? null : Number(row.cost),
    stock: row.quantity,
    dimensionKeys,
    peerVariantIndexes,
    firstGroupVariantIndexes,
  }));
  return {
    ...(deletedSpecDrafts?.length ? { deletedSpecDrafts } : {}),
    categoryId: context.categoryId,
    supplierId: context.supplierId,
    name: context.form.name.trim(),
    sku: context.form.merchantCode.trim(),
    mainImageMediaId: context.mainImageMediaId,
    mainImageMediaIds: context.mainImageMediaIds,
    videoMediaId: context.videoMediaId,
    detail: context.form.detail.trim(),
    totalStock: stock,
    guidePrice: guidePrice > 0 ? guidePrice : undefined,
    attributeDisplayOrder: {
      product: context.attributeFields.map((field) => String(field.attributeId)),
      sales: context.salesAttributeFields.map((field) => field.key),
    },
    attributes: context.attributeFields
      .map((field) => ({
        attributeId: field.attributeId,
        attributeName: field.label,
        value: templateAttributeValue(
          field,
          context.form[field.key],
          context.previousProduct?.attributes.find((entry) => entry.attributeId === field.attributeId)?.value,
        ),
      }))
      .filter(
        (attribute) =>
          attribute.value ||
          context.previousProduct?.attributes.some((entry) => entry.attributeId === attribute.attributeId),
      ),
    specDimensions: context.specMode === 'layered' ? context.specDimensions : [],
    variants: context.specRows.map((row) => {
      const previous =
        row.skuId == null ? undefined : context.previousProduct?.variants.find((variant) => variant.id === row.skuId);
      const photo = row.specPhoto
        ? { specImage: { field: row.specPhoto.field, mediaId: row.specPhoto.mediaId } }
        : hadSpecImages ? { specImage: null } : {};
      const editable = {
        costPrice: Number(row.cost),
        stock: Number(row.quantity || 0),
        allowOversell: row.allowOversell ?? previous?.allowOversell ?? false,
      };
      if (context.previousProduct?.firstShelved && previous) {
        const { id, variantLabel, displayMode, salesAttributes, material, lengthValue, color, sizeValue, costPrice, stock } = previous;
        const original = context.originalSpecRows?.find((item) => item.skuId === id);
        const costUnchanged = !row.cost.trim()
          || (original != null && (original.cost === row.cost || (Boolean(original.cost.trim()) && Number(original.cost) === editable.costPrice)));
        const stockUnchanged = original ? original.quantity === row.quantity : row.quantity === stock;
        const attributes = { ...salesAttributes };
        for (const field of context.salesAttributeFields) {
          if (context.specDimensions.some((dimension) => dimension.key === field.key)) continue;
          const value = templateAttributeValue(field, row[field.key], salesAttributes?.[field.key]);
          if (value || Object.hasOwn(attributes, field.key)) attributes[field.key] = value;
        }
        return {
          ...photo,
          id, variantLabel, displayMode, material, lengthValue, color, sizeValue,
          salesAttributes: attributes,
          ...(row.specGroupIds ? { specGroupIds: row.specGroupIds } : {}),
          costPrice: costUnchanged ? costPrice : editable.costPrice,
          stock: stockUnchanged ? stock : editable.stock,
          allowOversell: editable.allowOversell,
        };
      }
      const peers = context.removalPeerSkuIds?.(row);
      return {
        ...photo,
        id: row.skuId,
        ...(peers?.length ? { removalPeerSkuIds: peers } : {}),
        reactivatedFromSkuId: row.reactivatedFromSkuId,
        variantLabel: context.variantLabel(row),
        displayMode: row.mode,
        ...(row.mode === 'layered' && row.specGroupIds ? { specGroupIds: row.specGroupIds } : {}),
        salesAttributes: Object.fromEntries(
          context.salesAttributeFields
            .map((field) => [
              field.key,
              templateAttributeValue(
                context.specMode === 'layered' && context.specDimensions.some((dimension) => dimension.key === field.key)
                  ? { ...field, valueType: 'text' }
                  : field,
                row[field.key],
                previous?.salesAttributes?.[field.key],
              ),
            ])
            .filter(([key, value]) => value || !previous || Object.hasOwn(previous.salesAttributes ?? {}, key!)),
        ),
        material: row.material || undefined,
        lengthValue: row.length || undefined,
        color: row.color || undefined,
        sizeValue: row.size || undefined,
        ...editable,
      };
    }),
  };
};

interface OperationsPricePayloadContext {
  name: string;
  status: FinishedProductPayload['status'];
  specRows: SpecRow[];
  priceLevels: Array<{ id: number; name: string }>;
  variantLabel: (row: SpecRow) => string;
}

export const buildFinishedOperationsPricePayload = (
  context: OperationsPricePayloadContext,
): Pick<FinishedProductPayload, 'name' | 'status' | 'guidePrices' | 'markupPrices'> => ({
  name: context.name,
  status: context.status,
  guidePrices: context.specRows.map((row) => ({
    skuId: row.skuId!,
    variantLabel: context.variantLabel(row),
    costPrice: Number(row.cost),
    priceCoefficient: guideRate(row),
    price: Number(row.guide),
    priceSource: row.guidePriceSource ?? 'manual',
  })),
  markupPrices: context.specRows.flatMap((row) =>
    context.priceLevels.map((level) => {
      const price = row.markupPrices[level.id];
      return {
        skuId: row.skuId!,
        variantLabel: context.variantLabel(row),
        storeLevelId: level.id,
        storeLevelName: level.name,
        costPrice: Number(row.cost),
        priceCoefficient: price.exactCoefficient ?? Number(price.coefficient),
        price: Number(price.price),
        priceSource: price.priceSource,
        sourceConfigurationId: price.sourceConfigurationId,
      };
    }),
  ),
});
