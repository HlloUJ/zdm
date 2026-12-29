import { supplyRate } from '@/utils/supplyPrice';
import { guideAmount } from '@/utils/guidePrice';
import type { SlabPrice, SlabRecord } from '@/services/slabs';
import type { SlabItem } from '../shared/slabPageModel';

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
export type SheetRow = {
  product: SlabItem;
  cost?: number;
  prices: Prices;
  saved: Prices;
};
export type SlabDetail = Pick<SlabItem, 'id' | 'name' | 'code' | 'blockNo' | 'variety' | 'origin' | 'texture' | 'color'
  | 'grade' | 'image' | 'scanImageUrl' | 'designImageUrl' | 'videoUrl' | 'videoCoverUrl' | 'areaSquareMeter'
  | 'lengthMm' | 'widthMm' | 'thicknessMm' | 'toleranceMm' | `corner${1 | 2 | 3 | 4}${'Length' | 'Width'}Mm`>;
export const photo = (slab: SlabDetail) => slab.image
  ? { url: slab.image, title: '1:1主图' }
  : { url: slab.scanImageUrl || '', title: '扫描图' };
export function area(slab: SlabDetail) {
  const value = slab.areaSquareMeter ?? (slab.lengthMm && slab.widthMm ? slab.lengthMm * slab.widthMm / 1e6 : undefined);
  return value == null ? '—' : value.toFixed(2) + ' ㎡';
}
export function dimensions(slab: SlabItem) {
  const values = [slab.lengthMm, slab.widthMm, slab.thicknessMm];
  return values.every(v => v != null) ? values.join(' × ') + ' mm' : '—';
}
export const canFollow = (level: Level) => !!level.configurationId && level.priceCoefficient != null;
const formatter = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const display = (v: number | string) => v === '' ? '' : formatter.format(Number(v));

function stored(price?: Partial<SlabPrice>): Price {
  return {
    source: price?.priceSource ?? 'manual',
    // Keep the actual configured or historical coefficient, including four-place rates.
    rate: price?.priceCoefficient == null ? '' : String(price.priceCoefficient),
    amount: price?.price == null ? '' : price.price.toFixed(2),
  };
}
export function sheetRow(product: SlabItem, tiers: Tier[]): SheetRow {
  const cost = product.price.cost === '' ? undefined : Number(product.price.cost);
  const saved: Prices = {
    guide: product.price.guide === '' ? stored() : stored({
      price: Number(product.price.guide), priceCoefficient: product.guidePriceCoefficient,
      priceSource: product.guidePriceSource,
    }),
  };
  const byLevel = new Map(product.markupPrices?.map(price => [price.storeLevelId, price]));
  for (const tier of tiers) saved[tier.key] = stored(byLevel.get(tier.id));
  return { product, cost, saved, prices: { ...saved } };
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
  else if (rate != null && row.cost != null)
    row.prices[key] = { source: 'auto', rate: String(rate), amount: guideAmount(row.cost, rate).toFixed(2) };
}

export function fill(row: SheetRow, key: string, field: Field, value: string) {
  const cost = row.cost;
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
  if (row.cost === 0 && Number(amount) !== 0) return '成本价为零时，价格只能为零';
  if (key !== 'guide' && row.prices[key].source === 'manual' && Number(rate) <= 0) return '价格系数必须大于0';
  if (Number(rate) >= 1000) return '价格系数须小于 1000';
  if (Number(amount) >= 1e10) return '价格最多 10 位整数';
  return '';
}

type PricePatch = Pick<SlabRecord, 'costPrice' | 'guidePrice' | 'guidePriceCoefficient' | 'guidePriceSource' | 'markupPrices'>;
export function priceChanges(row: SheetRow, tiers: Tier[]): PricePatch | undefined {
  const costPrice = row.cost;
  if (costPrice == null) return;
  const patch: PricePatch = { costPrice };
  const guide = row.prices.guide;
  if (changed(row, 'guide') && guide.amount && guide.rate) {
    patch.guidePrice = Number(guide.amount);
    patch.guidePriceCoefficient = Number(guide.rate);
    patch.guidePriceSource = guide.source;
  }
  for (const level of tiers) {
    const pair = row.prices[level.key];
    if (!changed(row, level.key) || !pair.amount || !pair.rate) continue;
    (patch.markupPrices ??= []).push({
      storeLevelId: level.id, costPrice, priceCoefficient: Number(pair.rate), price: Number(pair.amount),
      priceSource: pair.source, sourceConfigurationId: pair.source === 'auto' ? level.configurationId : undefined,
    });
  }
  return patch.guidePrice != null || patch.markupPrices?.length ? patch : undefined;
}
