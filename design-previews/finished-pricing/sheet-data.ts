import gold from '../selection-grid/assets/06.jpg';
import black from '../selection-grid/assets/05.jpg';
import cross from '../selection-grid/assets/08.jpg';
import basin from '../selection-grid/assets/02.jpg';
import grey from '../selection-grid/assets/13.jpg';
import green from '../selection-grid/assets/16.jpg';
import coffee from '../selection-grid/assets/01.jpg';
import { supplyRate } from '@/utils/supplyPrice';
import { guideAmount } from '@/utils/guidePrice';

export const tiers = [
  { key: 'a', label: 'A级门店', rate: 1.3 },
  { key: 'b', label: 'B级门店', rate: 1.5 },
  { key: 'c', label: 'C级门店', rate: 1.7 },
  { key: 'd', label: 'D级门店', rate: 1.9 },
  { key: 'e', label: 'E级门店', rate: 2.1 },
  { key: 'f', label: 'F级门店', rate: 2.3 },
] as const;
export type Tier = typeof tiers[number]['key'];
export type Field = 'rate' | 'amount';
type TierPrices = Record<Tier, Record<Field, string>>;
export type Prices = TierPrices & {
  guide: { amount: string; source: 'auto' | 'manual' };
};
const defaultGuideRate = 3;

type Product = {
  id: string; name: string; cover: string; created: string; category: string;
  stone: string; craft: string; thickness: string; description: string;
};

type Variant = {
  id: string; created: string; size: string; feature: string; image?: string;
  cost: number; stock: number; guide?: number | null;
} & Partial<Record<Tier, number | null>>;
export type SheetRow = {
  product: Product; sku: Variant; prices: Prices;
};
function pricePair(cost: number, factor: number | null) {
  return factor === null ? { rate: '', amount: '' } : {
    rate: factor.toFixed(2), amount: guideAmount(cost, factor).toFixed(2),
  };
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
  else row.prices.guide = automaticGuide(row.sku.cost);
}

function initialRate(sku: Variant, level: typeof tiers[number]) {
  const override = sku[level.key];
  return override === undefined ? level.rate : override;
}

function group(product: Product, variants: Variant[]): SheetRow[] {
  return variants.map(sku => ({
    product, sku,
    prices: {
      guide: sku.guide === undefined ? automaticGuide(sku.cost)
        : { source: 'manual', amount: sku.guide?.toFixed(2) ?? '' },
      ...Object.fromEntries(tiers.map(level => [
        level.key, pricePair(sku.cost, initialRate(sku, level)),
      ])) as TierPrices,
    },
  }));
}

// Intentionally unsorted. The creation times determine both levels of ordering.
export function sheetRows(): SheetRow[] {
  const list = [
    ...group({
      id: '100062', name: '深灰石材椭圆餐桌', created: '2026-12-12', cover: grey,
      category: '餐厅家具 / 餐桌', stone: '云雾灰大理石', craft: '镜面抛光', thickness: '20 mm',
      description: '云雾灰大理石桌面搭配椭圆单柱底座。桌面沿椭圆轮廓打磨，边缘圆润。',
    }, [
      { id: '625012', stock: 8, created: '2026-12-13', feature: '椭圆单柱', size: '1600 × 850', cost: 1800, a: 1.3, b: 1.5 },
      { id: '625028', stock: 5, created: '2026-12-24', feature: '椭圆单柱', size: '1800 × 900', cost: 2100, a: 1.3, b: 1.5 },
    ]),
    ...group({
      id: '100086', name: '意式轻奢大理石餐桌', created: '2026-12-20', cover: gold,
      category: '餐厅家具 / 餐桌', stone: '白金纹大理石', craft: '镜面抛光', thickness: '20 mm',
      description: '白金纹大理石桌面经镜面抛光，浅色石面带有细密的金色纹路。每块天然石材的纹理略有差异。',
    }, [
      { id: '861201', stock: 10, created: '2026-12-20', feature: '哑黑梯形', size: '1400 × 800', image: black, cost: 1100, a: 1.3, b: 1.5 },
      { id: '861207', stock: 6, created: '2026-12-23', feature: '香槟金 U 形', size: '1800 × 900', image: gold, cost: 1600, a: 1.3, b: null },
      { id: '861205', stock: 6, created: '2026-12-22', feature: '黑色交叉', size: '1600 × 800', image: cross, cost: 1550, a: 1.35, b: 1.5 },
    ]),
    ...group({
      id: '100043', name: '墨绿石材中岛', created: '2026-12-08', cover: green,
      category: '厨房家具 / 中岛台', stone: '墨绿大理石', craft: '镜面抛光', thickness: '20 mm',
      description: '墨绿大理石中岛台面采用镜面抛光，保留石材天然纹理。台面与侧板纹路相接。',
    }, [
      { id: '432911', stock: 4, created: '2026-12-09', feature: '直边', size: '1800 × 800', cost: 2900, a: 1.3, b: 1.5 },
      { id: '432913', stock: 2, created: '2026-12-11', feature: '圆角', size: '2200 × 900', cost: 3600, a: 1.3, b: null },
    ]),
    ...group({
      id: '100075', name: '米色洞石一体盆', created: '2026-12-17', cover: basin,
      category: '卫浴 / 一体盆', stone: '米色洞石', craft: '细磨哑光', thickness: '18 mm',
      description: '米色洞石台面与盆体连为一体，表面细磨，保留洞石的自然孔隙与层次。',
    }, [
      { id: '751078', stock: 12, created: '2026-12-19', feature: '单盆', size: '1000 × 550', cost: 980, a: 1.3, b: 1.5 },
      { id: '751074', stock: 8, created: '2026-12-18', feature: '单盆', size: '800 × 500', cost: 860, guide: null, a: 1.3, b: null },
      { id: '751081', stock: 7, created: '2026-12-21', feature: '单盆', size: '1200 × 550', cost: 1180, a: null, b: 1.5 },
    ]),
    ...group({
      id: '100028', name: '深色石材圆形茶几', created: '2026-12-03', cover: coffee,
      category: '客厅家具 / 茶几', stone: '深啡网大理石', craft: '镜面抛光', thickness: '20 mm',
      description: '深啡网大理石圆形茶几，台面经镜面抛光，边缘作圆弧处理。',
    }, [
      { id: '283405', stock: 8, created: '2026-12-05', feature: '圆形', size: 'Ø 800', cost: 1050, a: 1.3, b: 1.5 },
      { id: '283402', stock: 4, created: '2026-12-04', feature: '圆形', size: 'Ø 600', cost: 880, a: 1.3, b: 1.5 },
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

export const detailLevels = tiers.map((tier, index) => ({ id: index + 1, name: tier.label }));

// The drawer keeps the product totals and shows only the selected SKU's saved prices.
export function sheetProductDetail(row: SheetRow, allRows: SheetRow[], prices: Prices) {
  const { product, sku } = row;
  const { guide } = prices;
  const skuId = Number(sku.id);
  return {
    id: Number(product.id), code: product.id, name: product.name, category: product.category,
    supplier: '云石家居', publisherType: 'supplier', createdByName: '云石家居', status: 'selling',
    image: product.cover, mainImageUrls: [product.cover], detail: product.description,
    attributes: [
      { attributeId: 1, attributeName: '材质', value: product.stone },
      { attributeId: 2, attributeName: '表面工艺', value: product.craft },
      { attributeId: 3, attributeName: '板材厚度', value: product.thickness },
    ],
    stock: allRows.filter(r => r.product.id === product.id).reduce((sum, r) => sum + r.sku.stock, 0),
    variants: [{
      id: skuId, variantLabel: sku.feature + ' · ' + sku.size + ' mm', displayMode: 'single' as const,
      stock: sku.stock, costPrice: sku.cost, salesAttributes: { feature: sku.feature, dimension: sku.size + ' mm' },
      specImage: sku.image ? { field: 'specText', mediaId: skuId, url: sku.image } : null,
    }],
    guidePrices: guide.amount === '' ? [] : [{
      skuId, costPrice: sku.cost, price: Number(guide.amount), priceSource: guide.source,
      priceCoefficient: guide.source === 'auto' ? defaultGuideRate
        : sku.cost > 0 ? Number(supplyRate(Number(guide.amount), sku.cost)) : undefined,
    }],
    markupPrices: tiers.flatMap(({ key }, index) => {
      const { rate, amount } = prices[key];
      if (!rate || !amount) return [];
      return [{
        skuId, storeLevelId: detailLevels[index].id, costPrice: sku.cost,
        priceCoefficient: Number(rate), price: Number(amount),
        priceSource: Number(rate) === initialRate(sku, tiers[index]) ? 'auto' as const : 'manual' as const,
      }];
    }),
  };
}
