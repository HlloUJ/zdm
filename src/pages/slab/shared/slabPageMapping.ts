import type { SlabPrice } from '@/services/slabs';
import type { ProductForm, SlabItem } from './slabPageModel';

export const toNumber = (value: string) => {
  const parsed = Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : 0;
};
export const formatPrice = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2));
export const formatRatio = (value: number) => value.toFixed(2);

export const fillSlabProductForm = (
  row: SlabItem,
  form: ProductForm,
  initializePrices: (prices?: SlabPrice[]) => void,
) => {
  Object.assign(form, {
    variety: row.variety,
    origin: row.origin,
    textureId: row.textureId,
    colorId: row.colorId,
    gradeId: row.gradeId,
    length: row.lengthMm == null ? '' : String(row.lengthMm),
    width: row.widthMm == null ? '' : String(row.widthMm),
    height: row.thicknessMm == null ? '' : String(row.thicknessMm),
    tolerance: row.toleranceMm == null ? '' : String(row.toleranceMm),
    corner1Length: row.corner1LengthMm == null ? '' : String(row.corner1LengthMm),
    corner1Width: row.corner1WidthMm == null ? '' : String(row.corner1WidthMm),
    corner2Length: row.corner2LengthMm == null ? '' : String(row.corner2LengthMm),
    corner2Width: row.corner2WidthMm == null ? '' : String(row.corner2WidthMm),
    corner3Length: row.corner3LengthMm == null ? '' : String(row.corner3LengthMm),
    corner3Width: row.corner3WidthMm == null ? '' : String(row.corner3WidthMm),
    corner4Length: row.corner4LengthMm == null ? '' : String(row.corner4LengthMm),
    corner4Width: row.corner4WidthMm == null ? '' : String(row.corner4WidthMm),
    supplier: row.supplierId ? row.tenant : '',
    cost: row.price.cost,
    stock: row.stock == null ? '' : String(row.stock),
    blockNo: row.blockNo ?? '',
    sku: row.sku,
    guideRatio:
      row.guidePriceCoefficient != null
        ? formatRatio(row.guidePriceCoefficient)
        : row.price.cost && row.price.guide
          ? formatRatio(toNumber(row.price.guide) / toNumber(row.price.cost))
          : '',
    guidePrice: row.price.guide,
    guidePriceSource: row.guidePriceSource ?? 'manual',
  });
  initializePrices(row.markupPrices);
};
