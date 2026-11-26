import tableImage from '../../src/pages/order/prototype/assets/product-table.png';
import chairImage from '../../src/pages/order/prototype/assets/product-chair.png';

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
export type Bundle = { id: number; enabled: boolean; members: Member[] };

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

const catalog = new Map(products.map(product => [product.id, product]));
function makeBundle(id: number, enabled: boolean, entries: [string, number][]): Bundle {
  return { id, enabled, members: entries.map(([key, quantity]) => ({ product: catalog.get(key)!, quantity })) };
}

export function sampleBundles(): Bundle[] {
  return [
    makeBundle(1, true, [['812003', 1], ['812019', 4], ['630001', 1]]),
    makeBundle(2, true, [['812003', 1], ['812019', 6]]),
    makeBundle(3, true, [['720016', 2], ['630018', 1]]),
    makeBundle(4, true, [['630012', 1], ['630001', 1]]),
    makeBundle(5, true, [['812019', 2], ['720028', 8]]),
    makeBundle(6, false, [['812003', 1], ['630012', 1]]),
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
export function money(price: Price) {
  const [min, max] = price.map(value => numberFormat.format(value));
  return min === max ? '¥' + min : '¥' + min + '–' + max;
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
