import type { SlabSample } from './slabs';
import { supplyRate } from '@/utils/supplyPrice';
import { guideAmount } from '@/utils/guidePrice';

export const tiers = [
  { key: 'a', label: 'A级门店', configurationId: 1, rate: 1.3 },
  { key: 'b', label: 'B级门店', configurationId: 2, rate: 1.5 },
  { key: 'c', label: 'C级门店', configurationId: 3, rate: 1.7 },
  { key: 'd', label: 'D级门店', configurationId: 4, rate: 1.9 },
  { key: 'e', label: 'E级门店', configurationId: 5, rate: 2.1 },
  { key: 'f', label: 'F级门店', configurationId: 6, rate: 2.3 },
  { key: 'g', label: 'G级门店', configurationId: 7, rate: 2.4 },
  { key: 'h', label: 'H级门店', configurationId: 8, rate: 2.5 },
  { key: 'i', label: 'I级门店', configurationId: 9, rate: 2.6 },
  { key: 'j', label: 'J级门店', configurationId: 10, rate: 2.7 },
] as const;
type Level = typeof tiers[number];
export type Tier = Level['key'];
export type Field = 'rate' | 'amount';
type TierPrice = Record<Field, string> & {
  source: 'auto' | 'manual';
  sourceConfigurationId?: number;
};
type TierPrices = Record<Tier, TierPrice>;
export type Prices = TierPrices & {
  guide: { amount: string; source: 'auto' | 'manual' };
};
const defaultGuideRate = 3;

export const canFollow = (level: Level) => Boolean(level.configurationId) && level.rate != null;

function pricePair(cost: number, level: Level, factor: number | null = level.rate): TierPrice {
  const follow = canFollow(level) && factor === level.rate;
  return {
    source: follow ? 'auto' : 'manual',
    sourceConfigurationId: follow ? level.configurationId : undefined,
    rate: factor == null ? '' : factor.toFixed(2),
    amount: factor == null ? '' : guideAmount(cost, factor).toFixed(2),
  };
}

function markManual(pair: TierPrice) {
  pair.source = 'manual';
  pair.sourceConfigurationId = undefined;
}

export function toggleTier(row: SheetRow, level: Level) {
  const pair = row.prices[level.key];
  if (pair.source === 'auto') markManual(pair);
  else if (canFollow(level)) row.prices[level.key] = pricePair(row.cost, level);
}

function automaticGuide(cost: number): Prices['guide'] {
  return { source: 'auto', amount: guideAmount(cost, defaultGuideRate).toFixed(2) };
}

export function writeGuide(row: SheetRow, amount: string) {
  row.prices.guide = { amount, source: 'manual' };
}

export function toggleGuide(row: SheetRow) {
  const guide = row.prices.guide;
  if (guide.source === 'auto') writeGuide(row, guide.amount);
  else row.prices.guide = automaticGuide(row.cost);
}

export function fill(row: SheetRow, tier: Tier, field: Field, value: string) {
  const pair = row.prices[tier];
  markManual(pair);
  pair[field] = value;
  if (field === 'amount') pair.rate = value === '' || row.cost <= 0 ? '' : supplyRate(Number(value), row.cost);
  else pair.amount = value === '' ? '' : guideAmount(row.cost, Number(value)).toFixed(2);
}
export const missing = (p: Prices) => tiers.some(t => p[t.key].amount === '');
export const display = (v: number | string) => v === '' ? '' :
  Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type SheetRow = SlabSample & { prices: Prices };
export type DetailField = { label: string; value: string };
export const dimensions = (row: SheetRow) => [row.lengthMm, row.widthMm, row.thicknessMm].join(' × ') + ' mm';
export const photo = (row: SheetRow) => row.main
  ? { url: row.main, title: '1:1主图' }
  : { url: row.scan, title: '扫描图' };

export function sheetRows(slabs: SlabSample[]): SheetRow[] {
  return [...slabs].sort((a, b) => b.created - a.created).map(slab => {
    const guide: Prices['guide'] = slab.guideMissing
      ? { source: 'manual', amount: '' } : automaticGuide(slab.cost);
    const prices = Object.fromEntries(tiers.map(level => [
      level.key, pricePair(slab.cost, level, slab.factors[level.key]),
    ])) as TierPrices;
    return { ...slab, prices: { guide, ...prices } };
  });
}
