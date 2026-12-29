import { supplyRate } from '@/utils/supplyPrice';
import { guideAmount } from '@/utils/guidePrice';
import type { FinishedProductGuidePrice, FinishedProductPrice, FinishedProductVariant } from '@/services/finishedProducts';
import type { SpecRow, StockItem } from '../shared/finishedStockPageModel';
import { operationsHistoricalLayeredFields, type HistoricalSpec } from '../management/historicalSpecification';

export interface Level {
  id: number;
  name: string;
  configurationId?: number;
  priceCoefficient?: number;
}
export type Tier = Level & { key: string };
export type Field = 'rate' | 'amount';
type Price = Record<Field, string> & { source: 'auto' | 'manual' };
type Prices = Record<string, Price>;
type Variant = FinishedProductVariant & { id: number; createdAt?: string };
export type SheetRow = {
  product: StockItem;
  sku: Variant;
  prices: Prices;
  saved: Prices;
};
export const canFollow = (level: Level) => !!level.configurationId && level.priceCoefficient != null;
export type DetailRow = {
  product: Partial<HistoricalSpec> & Pick<StockItem, 'id' | 'name' | 'image' | 'mainImageUrls' | 'category' | 'detail' | 'attributes'>;
  sku: Pick<Variant, 'id' | 'variantLabel' | 'displayMode' | 'salesAttributes' | 'material' | 'lengthValue' | 'color' | 'sizeValue' | 'specImage'>;
};
export const productCover = (product: DetailRow['product']) => product.mainImageUrls?.[0] || product.image;
export const picture = ({ product, sku }: DetailRow) => sku.specImage?.url || productCover(product);
const formatter = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const display = (v: number | string) => v === '' ? '' : formatter.format(Number(v));

function stored(price?: FinishedProductGuidePrice): Price {
  return {
    source: price?.priceSource ?? 'manual',
    // Keep the actual configured or historical coefficient, including four-place rates.
    rate: price?.priceCoefficient == null ? '' : String(price.priceCoefficient),
    amount: price?.price == null ? '' : price.price.toFixed(2),
  };
}
function newest(a: { id: number; createdAt?: string }, b: { id: number; createdAt?: string }) {
  return (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || b.id - a.id;
}
export function sheetRows(products: StockItem[], tiers: Tier[]): SheetRow[] {
  return products.slice().sort(newest).flatMap(product => {
    const guides = new Map(product.guidePrices?.map(g => [g.skuId, g]));
    const prices = new Map(product.markupPrices?.map(m => [m.skuId + '/' + m.storeLevelId, m]));
    return product.variants.filter((v): v is Variant => v.id != null).sort(newest).map(sku => {
      const saved: Prices = { guide: stored(guides.get(sku.id)) };
      for (const tier of tiers) saved[tier.key] = stored(prices.get(sku.id + '/' + tier.id));
      // Edits replace a pair as a unit. The original remains stable while filtering and paging.
      return { product, sku, saved, prices: { ...saved } };
    });
  });
}

export function missing(row: SheetRow, tiers: Tier[]) {
  return tiers.some(level => {
    const pair = row.saved[level.key];
    return pair.amount === '' || pair.rate === '';
  });
}
export function changed(row: SheetRow, key: string) {
  const before = row.saved[key], after = row.prices[key];
  return before.source !== after.source || before.amount !== after.amount || Number(before.rate) !== Number(after.rate);
}

export function toggleSource(row: SheetRow, key: string, rate?: number) {
  const pair = row.prices[key];
  if (pair.source === 'auto') row.prices[key] = { ...pair, source: 'manual' };
  else if (rate != null && row.sku.costPrice != null)
    row.prices[key] = { source: 'auto', rate: String(rate), amount: guideAmount(row.sku.costPrice, rate).toFixed(2) };
}

export function fill(row: SheetRow, key: string, field: Field, value: string) {
  const cost = row.sku.costPrice;
  if (cost == null) return;
  if (value === '') {
    row.prices[key] = stored();
  } else if (field === 'amount') {
    const rate = cost > 0 ? supplyRate(Number(value), cost) : row.prices[key].rate || '0';
    row.prices[key] = { source: 'manual', amount: value, rate };
  } else {
    row.prices[key] = { source: 'manual', rate: value, amount: guideAmount(cost, Number(value)).toFixed(2) };
  }
}

// No price deletion is implied by a blank editor. A zero amount, in contrast, is an explicit price.
export function restoreBlank(row: SheetRow, key: string) {
  if (!row.prices[key].amount) row.prices[key] = row.saved[key];
}
export function issue(row: SheetRow, key: string) {
  if (!changed(row, key)) return '';
  const { amount, rate } = row.prices[key];
  if (!amount || !rate) return '请填写完整的价格';
  if (row.sku.costPrice === 0 && Number(amount) !== 0) return '成本价为零时，价格只能为零';
  if (Number(rate) >= 1000) return '价格系数须小于 1000';
  if (Number(amount) >= 1e10) return '价格最多 10 位整数';
  return '';
}

export function priceChanges(rows: SheetRow[], tiers: Tier[]) {
  const byProduct = new Map<number, {
    expectedSpecRevision?: number;
    guidePrices: FinishedProductGuidePrice[];
    markupPrices: FinishedProductPrice[];
  }>();
  for (const row of rows) {
    const { product, sku } = row;
    const costPrice = sku.costPrice;
    if (costPrice == null) continue;
    const add = (key: string, tier?: Tier) => {
      const pair = row.prices[key];
      if (!changed(row, key) || !pair.amount || !pair.rate) return;
      let request = byProduct.get(product.id);
      if (!request) {
        request = { expectedSpecRevision: product.specRevision, guidePrices: [], markupPrices: [] };
        byProduct.set(product.id, request);
      }
      const price = {
        skuId: sku.id, variantLabel: sku.variantLabel, costPrice, priceCoefficient: Number(pair.rate),
        price: Number(pair.amount), priceSource: pair.source,
      };
      if (!tier) request.guidePrices.push(price);
      else request.markupPrices.push({
        ...price, storeLevelId: tier.id, sourceConfigurationId: pair.source === 'auto' ? tier.configurationId : undefined,
      });
    };
    add('guide');
    tiers.forEach(level => add(level.key, level));
  }
  return byProduct;
}

// The batch editor converts empty text to zero when assembling a full payload.
// For partial submissions inspect the original text, then omit unchanged sibling cells.
export function partialBatchPrices(product: StockItem, edited: SpecRow[], payload: Pick<StockItem, 'guidePrices' | 'markupPrices'>) {
  const byId = new Map(edited.map(row => [row.skuId, row]));
  const guides = new Map(product.guidePrices?.map(price => [price.skuId, price]));
  const tiers = new Map(product.markupPrices?.map(price => [price.skuId + '/' + price.storeLevelId, price]));
  const differs = (price: FinishedProductGuidePrice, saved?: FinishedProductGuidePrice) =>
    !saved || price.price !== saved.price || price.priceCoefficient !== saved.priceCoefficient
    || price.costPrice !== saved.costPrice || (price.priceSource ?? 'manual') !== (saved.priceSource ?? 'manual');
  return {
    guidePrices: payload.guidePrices?.filter(price =>
      byId.get(price.skuId)?.guide && differs(price, guides.get(price.skuId))),
    markupPrices: payload.markupPrices?.filter(price =>
      byId.get(price.skuId)?.markupPrices[price.storeLevelId]?.price &&
      differs(price, tiers.get(price.skuId + '/' + price.storeLevelId))),
  };
}

export function categoryFields({ product, sku }: DetailRow, labels: Record<string, string>) {
  const snapshot = product.attributeTemplateSnapshot ?? [];
  const names: Record<string, string> = {
    material: '材质', length: '长度', color: '颜色', size: '尺寸', ...labels,
    ...Object.fromEntries(snapshot.map(field => ['attribute_' + field.attributeId, field.name])),
  };
  const salesValues: Record<string, string | undefined> = {
    material: sku.material, length: sku.lengthValue, color: sku.color, size: sku.sizeValue, ...sku.salesAttributes,
  };
  const specKeys = sku.displayMode === 'layered'
    ? operationsHistoricalLayeredFields({ ...product, variants: product.variants ?? [sku] }).slice(0, 3) : [];
  const dimensions = specKeys.map(key => ({
    label: names[key] || product.specDimensions?.find(dim => dim.key === key)?.name || key,
    value: salesValues[key] ?? '未填写',
  }));
  const attributes = new Map(product.attributes.map(item => ['attribute_' + item.attributeId, item]));
  function keys(role: 'product' | 'sales', present: string[]) {
    const configured = snapshot.filter(field => field.attributeRole === role)
      .sort((a, b) => a.sortOrder - b.sortOrder).map(field => 'attribute_' + field.attributeId);
    const fields = new Set([...configured, ...present]);
    return [...new Set([...(product.attributeDisplayOrder?.[role] ?? []).filter(key => fields.has(key)), ...fields])];
  }
  const sales = keys('sales', Object.keys(salesValues).filter(key => salesValues[key] != null))
    .filter(key => !specKeys.some(dimension => dimension === key))
    .map(key => ({ label: names[key] || key, value: salesValues[key] }));
  const basic = keys('product', [...attributes.keys()]).map(key => ({
    label: attributes.get(key)?.attributeName || names[key] || key, value: attributes.get(key)?.value,
  }));
  return { dimensions: dimensions.length ? dimensions : [{ label: '', value: sku.variantLabel }], basic, sales };
}
