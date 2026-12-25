import gold from '../selection-grid/assets/06.jpg';
import black from '../selection-grid/assets/05.jpg';
import cross from '../selection-grid/assets/08.jpg';
import basin from '../selection-grid/assets/02.jpg';
import grey from '../selection-grid/assets/13.jpg';
import green from '../selection-grid/assets/16.jpg';
import coffee from '../selection-grid/assets/01.jpg';
import { supplyRate } from '@/utils/supplyPrice';
import { guideAmount } from '@/utils/guidePrice';

export const tiers = [{ key: 'a', label: 'A级门店' }, { key: 'b', label: 'B级门店' }] as const;
export type Tier = typeof tiers[number]['key'];
export type Field = 'rate' | 'amount';
export type Prices = Record<Tier, Record<Field, string>>;

type Product = {
  id: string; name: string; cover: string; created: string; category: string;
  stone: string; craft: string; thickness: string;
};

type Variant = {
  id: string; created: string; size: string; feature: string; image?: string;
  cost: number; a: number | null; b: number | null;
};
export type SheetRow = {
  product: Product; sku: Variant; guide: number; prices: Prices;
};
function pricePair(cost: number, factor: number | null) {
  return factor === null ? { rate: '', amount: '' } : {
    rate: factor.toFixed(2), amount: guideAmount(cost, factor).toFixed(2),
  };
}

function group(product: Product, variants: Variant[]): SheetRow[] {
  return variants.map(sku => ({
    product, sku, guide: guideAmount(sku.cost, 3),
    prices: { a: pricePair(sku.cost, sku.a), b: pricePair(sku.cost, sku.b) },
  }));
}

// Intentionally unsorted. The creation times determine both levels of ordering.
export function sheetRows(): SheetRow[] {
  const list = [
    ...group({
      id: '100062', name: '深灰石材椭圆餐桌', created: '2026-12-12', cover: grey,
      category: '餐厅家具 / 餐桌', stone: '云雾灰大理石', craft: '镜面抛光', thickness: '20 mm',
    }, [
      { id: '625012', created: '2026-12-13', feature: '椭圆单柱', size: '1600 × 850', cost: 1800, a: 1.3, b: 1.5 },
      { id: '625028', created: '2026-12-24', feature: '椭圆单柱', size: '1800 × 900', cost: 2100, a: 1.3, b: 1.5 },
    ]),
    ...group({
      id: '100086', name: '意式轻奢大理石餐桌', created: '2026-12-20', cover: gold,
      category: '餐厅家具 / 餐桌', stone: '白金纹大理石', craft: '镜面抛光', thickness: '20 mm',
    }, [
      { id: '861201', created: '2026-12-20', feature: '哑黑梯形', size: '1400 × 800', image: black, cost: 1100, a: 1.3, b: 1.5 },
      { id: '861207', created: '2026-12-23', feature: '香槟金 U 形', size: '1800 × 900', image: gold, cost: 1600, a: 1.3, b: null },
      { id: '861205', created: '2026-12-22', feature: '黑色交叉', size: '1600 × 800', image: cross, cost: 1550, a: 1.35, b: 1.5 },
    ]),
    ...group({
      id: '100043', name: '墨绿石材中岛', created: '2026-12-08', cover: green,
      category: '厨房家具 / 中岛台', stone: '墨绿大理石', craft: '镜面抛光', thickness: '20 mm',
    }, [
      { id: '432911', created: '2026-12-09', feature: '直边', size: '1800 × 800', cost: 2900, a: 1.3, b: 1.5 },
      { id: '432913', created: '2026-12-11', feature: '圆角', size: '2200 × 900', cost: 3600, a: 1.3, b: null },
    ]),
    ...group({
      id: '100075', name: '米色洞石一体盆', created: '2026-12-17', cover: basin,
      category: '卫浴 / 一体盆', stone: '米色洞石', craft: '细磨哑光', thickness: '18 mm',
    }, [
      { id: '751078', created: '2026-12-19', feature: '单盆', size: '1000 × 550', cost: 980, a: 1.3, b: 1.5 },
      { id: '751074', created: '2026-12-18', feature: '单盆', size: '800 × 500', cost: 860, a: 1.3, b: null },
      { id: '751081', created: '2026-12-21', feature: '单盆', size: '1200 × 550', cost: 1180, a: null, b: 1.5 },
    ]),
    ...group({
      id: '100028', name: '深色石材圆形茶几', created: '2026-12-03', cover: coffee,
      category: '客厅家具 / 茶几', stone: '深啡网大理石', craft: '镜面抛光', thickness: '20 mm',
    }, [
      { id: '283405', created: '2026-12-05', feature: '圆形', size: 'Ø 800', cost: 1050, a: 1.3, b: 1.5 },
      { id: '283402', created: '2026-12-04', feature: '圆形', size: 'Ø 600', cost: 880, a: 1.3, b: 1.5 },
    ]),
  ];
  return list.sort((x, y) =>
    y.product.created.localeCompare(x.product.created) ||
    y.product.id.localeCompare(x.product.id) ||
    y.sku.created.localeCompare(x.sku.created) ||
    y.sku.id.localeCompare(x.sku.id));
}

export function fill(row: SheetRow, tier: Tier, field: Field, value: string) {
  const pair = row.prices[tier];
  pair[field] = value;
  if (field === 'amount') pair.rate = value === '' ? '' : supplyRate(Number(value), row.sku.cost);
  else pair.amount = value === '' ? '' : guideAmount(row.sku.cost, Number(value)).toFixed(2);
}
export const missing = (p: Prices) => tiers.some(t => p[t.key].amount === '');
export const picture = (r: SheetRow) => r.sku.image || r.product.cover;
export const display = (v: number | string) => v === '' ? '' :
  Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
