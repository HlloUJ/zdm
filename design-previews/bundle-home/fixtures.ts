import tableImage from '../../src/pages/order/prototype/assets/product-table.png';
import chairImage from '../../src/pages/order/prototype/assets/product-chair.png';
import { variant } from './preview-context';

export const kinds = ['成品现货', '配件', '服务'] as const;
export type Kind = (typeof kinds)[number];
export type Price = [number, number];
export type Product = {
  id: string;
  name: string;
  kind: Kind;
  price: Price | null;
  image?: string;
  icon?: string;
  unavailable?: '已停用' | '已删除';
};
export type Member = { product: Product; quantity: number };
export type Shelf = 'warehouse' | 'selling' | 'recycle';
export type Bundle = { id: number; enabled: boolean; members: Member[]; shelf?: Shelf };

export const products: Product[] = [
  { id: '812003', name: '云白岩板餐桌', kind: '成品现货', price: [1980, 2380], image: tableImage },
  { id: '812019', name: '米白软包餐椅', kind: '成品现货', price: [360, 360], image: chairImage },
  { id: '720016', name: '五金桌腿', kind: '配件', price: [160, 160], icon: 'component-grid' },
  { id: '720028', name: '羊毛毡脚垫', kind: '配件', price: [8, 8], icon: 'layers', unavailable: '已停用' },
  { id: '810032', name: '黄铜拉手', kind: '配件', price: [32, 32], icon: 'component-grid' },
  { id: '630001', name: '上门安装', kind: '服务', price: [120, 120], icon: 'tools' },
  { id: '630012', name: '同城配送', kind: '服务', price: [80, 80], icon: 'vehicle' },
  { id: '630018', name: '桌架拆装', kind: '服务', price: null, icon: 'tools', unavailable: '已删除' },
];

const diningProducts: Product[] = [
  { id: '812041', name: '云白岩板伸缩餐桌', kind: '成品现货', price: [2380, 2980], image: tableImage },
  { id: '720041', name: '可调节金属桌腿', kind: '配件', price: [90, 90], icon: 'component-grid' },
  { id: '720042', name: '亚麻编织隔热餐垫', kind: '配件', price: [28, 48], icon: 'layers' },
  { id: '720043', name: '硅胶静音椅脚套', kind: '配件', price: [12, 12], icon: 'component-grid' },
  { id: '720044', name: '桌面防滑定位垫', kind: '配件', price: [16, 16], icon: 'layers' },
  { id: '720045', name: '透明防撞护角', kind: '配件', price: [18, 18], icon: 'component-grid' },
  { id: '720046', name: '备用安装螺丝包', kind: '配件', price: [9, 9], icon: 'component-grid' },
];
export const selectedProducts = [...products, ...diningProducts];
const catalog = new Map(selectedProducts.map(product => [product.id, product]));
function makeBundle(id: number, enabled: boolean, entries: [string, number][]): Bundle {
  return { id, enabled, members: entries.map(([key, quantity]) => ({ product: catalog.get(key)!, quantity })) };
}

export function sampleBundles(selected = false): Bundle[] {
  const original = [
    makeBundle(1, true, [['812003', 1], ['812019', 4], ['630001', 1]]),
    makeBundle(2, true, [['812003', 1], ['812019', 6]]),
    makeBundle(3, true, [['720016', 2], ['630018', 1]]),
    makeBundle(4, true, [['630012', 1], ['630001', 1]]),
    makeBundle(5, true, [['812019', 2], ['720028', 8]]),
    makeBundle(6, false, [['812003', 1], ['630012', 1]]),
  ];
  if (!selected) return original;
  const dining = makeBundle(8, true, [
    ['812041', 1], ['812019', 4], ['720041', 4], ['720042', 4], ['720043', 4],
    ['720044', 2], ['720045', 4], ['720046', 1], ['630012', 1], ['630001', 1],
  ]);
  return [
    { ...dining, shelf: 'selling' },
    ...original.map((bundle): Bundle => ({ ...bundle, shelf: [3, 6].includes(bundle.id) ? 'warehouse' : 'selling' })),
    { ...makeBundle(9, false, [['812019', 2], ['630001', 1]]), shelf: 'recycle' },
  ];
}

export function total(members: Member[]): Price | null {
  if (!members.length) return null;
  let floor = 0;
  let ceiling = 0;
  for (const { product, quantity } of members) {
    if (!product.price) return null;
    floor += product.price[0] * quantity;
    ceiling += product.price[1] * quantity;
  }
  return [floor, ceiling];
}

const numberFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
const rangeSeparator = variant === '01' ? '～' : '–';
export function money(price: Price) {
  const [min, max] = price.map(value => numberFormat.format(value));
  return min === max ? '¥' + min : '¥' + min + rangeSeparator + max;
}
export function summary(members: Member[]) {
  return members.map(({ product, quantity }) => product.name + ' ×' + quantity).join('、');
}
export function membership(members: Member[]) {
  return members.map(member => member.product.id).sort().join(',');
}
export function related(product: Product, bundles: Bundle[]) {
  return bundles.filter(bundle => bundle.enabled && bundle.members.some(member => member.product.id === product.id));
}
