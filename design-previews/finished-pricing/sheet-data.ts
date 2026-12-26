import gold from '../selection-grid/assets/06.jpg';
import black from '../selection-grid/assets/05.jpg';
import cross from '../selection-grid/assets/08.jpg';
import basin from '../selection-grid/assets/02.jpg';
import grey from '../selection-grid/assets/13.jpg';
import green from '../selection-grid/assets/16.jpg';
import coffee from '../selection-grid/assets/01.jpg';
import round from '../selection-grid/assets/04.jpg';
import longTable from '../selection-grid/assets/14.jpg';
import waterfall from '../selection-grid/assets/15.jpg';
import quartz from '../selection-grid/assets/17.jpg';
import doubleBasin from '../selection-grid/assets/18.jpg';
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
  else if (canFollow(level)) row.prices[level.key] = pricePair(row.sku.cost, level);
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

function group(product: Product, variants: Variant[]): SheetRow[] {
  return variants.map(sku => ({
    product, sku,
    prices: {
      guide: sku.guide === undefined ? automaticGuide(sku.cost)
        : { source: 'manual', amount: sku.guide?.toFixed(2) ?? '' },
      ...Object.fromEntries(tiers.map(level => [
        level.key, pricePair(sku.cost, level, sku[level.key]),
      ])) as TierPrices,
    },
  }));
}

// Add 47 older products with four sizes each, keeping the original 12 SKUs first.
function additionalRows(): SheetRow[] {
  const table = ['2000 × 1000', '1800 × 900', '1600 × 850', '1400 × 800'];
  const island = ['2400 × 1000', '2200 × 900', '2000 × 900', '1800 × 800'];
  const styles = [
    ['白金纹圆桌', round, '餐厅家具 / 餐桌', '白金纹大理石', '圆形', ['Ø 1600', 'Ø 1500', 'Ø 1350', 'Ø 1200'], 1580],
    ['洞石长餐桌', longTable, '餐厅家具 / 餐桌', '米色洞石', '长方形', table, 1920],
    ['白金纹中岛', waterfall, '厨房家具 / 中岛台', '白金纹大理石', '瀑布边', island, 3180],
    ['石英石岛台', quartz, '厨房家具 / 中岛台', '奶油石英石', '早餐台', island, 1680],
    ['石材双盆柜', doubleBasin, '卫浴 / 浴室柜', '白灰纹大理石', '双盆', ['2000 × 600', '1800 × 600', '1600 × 550', '1400 × 550'], 1420],
    ['墨绿石中岛', green, '厨房家具 / 中岛台', '墨绿大理石', '一体式', island, 2860],
    ['灰纹椭圆桌', grey, '餐厅家具 / 餐桌', '云雾灰大理石', '椭圆形', table, 1750],
    ['深啡圆茶几', coffee, '客厅家具 / 茶几', '深啡网大理石', '圆形', ['Ø 1000', 'Ø 900', 'Ø 800', 'Ø 600'], 780],
  ] as const;
  const edges = ['直边', '圆边', '斜边', '海棠边', '半圆边', '小斜边'];
  return Array.from({ length: 47 }, (_, index) => {
    const [name, cover, category, stone, feature, sizes, base] = styles[index % styles.length];
    const edgeIndex = Math.floor(index / styles.length);
    const edge = edges[edgeIndex];
    const created = (hour: number) => new Date(Date.UTC(2026, 10, 30 - index, hour)).toISOString();
    const craft = stone.includes('洞石') ? '细磨哑光' : '镜面抛光';
    return group({
      id: String(190047 - index), name: edge + '·' + name, cover, category, stone, craft,
      thickness: '20 mm', created: created(8),
      description: name + '采用' + stone + '，台面做' + craft + '处理，边缘采用' + edge + '工艺。',
    }, sizes.map((size, offset) => {
      const n = index * sizes.length + offset;
      const sku: Variant = {
        id: String(580188 - n), created: created(12 - offset), feature, size,
        cost: base + (3 - offset) * 160 + edgeIndex * 50, stock: 1 + n % 18,
      };
      if ((n + 1) % 31 === 0) sku.guide = null;
      if ((n + 1) % 9 === 0) sku[tiers[Math.floor(n / 9) % tiers.length].key] = null;
      else if ((n + 1) % 7 === 0) {
        const level = tiers[n % tiers.length];
        sku[level.key] = Number((level.rate + 0.05).toFixed(2));
      }
      return sku;
    }));
  }).flat();
}

// Intentionally unsorted. The creation times determine both levels of ordering.
export function sheetRows(): SheetRow[] {
  const list = [
    ...additionalRows(),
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
  markManual(pair);
  pair[field] = value;
  if (field === 'amount') pair.rate = value === '' || row.sku.cost <= 0 ? '' : supplyRate(Number(value), row.sku.cost);
  else pair.amount = value === '' ? '' : guideAmount(row.sku.cost, Number(value)).toFixed(2);
}
export const missing = (p: Prices) => tiers.some(t => p[t.key].amount === '');
export const picture = (r: SheetRow) => r.sku.image || r.product.cover;
export const display = (v: number | string) => v === '' ? '' :
  Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function sheetProductDetail(row: SheetRow, allRows: SheetRow[]) {
  const { product, sku } = row;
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
      stock: sku.stock, salesAttributes: { feature: sku.feature, dimension: sku.size + ' mm' },
      specImage: sku.image ? { field: 'specText', mediaId: skuId, url: sku.image } : null,
    }],
  };
}
