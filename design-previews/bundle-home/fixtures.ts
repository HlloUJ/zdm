import tableImage from '../../src/pages/order/prototype/assets/product-table.png';
import chairImage from '../../src/pages/order/prototype/assets/product-chair.png';
import { variant } from './preview-context';

export const kinds = ['成品现货', '配件', '服务'] as const;
export type Kind = (typeof kinds)[number];
export type Price = [number, number];
export type Product = {
  id: string;
  name: string;
  price: Price | null;
  image?: string;
  icon?: string;
  archivedTag?: '已停用';
} & (
  | { kind: '成品现货' | '配件'; storeCategoryId?: number; sourceStatus: '仓库中' | '已上架' | '已售完' | '回收站' | '彻底删除' }
  | { kind: '服务'; sourceStatus: '启用' | '停用' | '删除' }
);
export type Member = { product: Product; quantity: number };
export type StockProduct = Extract<Product, { kind: '成品现货' | '配件' }>;
export function isStockProduct(product: Product): product is StockProduct {
  return product.kind === '成品现货' || product.kind === '配件';
}
export type Shelf = 'warehouse' | 'selling' | 'recycle';
export type Bundle = { id: number; createdAt: string; members: Member[]; shelf: Shelf };
export type RecycleAction = 'restore-stock' | 'purge' | 'clear-recycle';
export type BundleAction = 'edit' | 'shelf' | 'off-shelf' | 'delete' | Exclude<RecycleAction, 'clear-recycle'>;
export type BundleBatchAction = Exclude<BundleAction, 'edit'> | 'clear-recycle';

export function unavailableState(product: Product): '已停用' | '已删除' | undefined {
  if (product.kind === '服务') {
    if (product.sourceStatus === '停用') return '已停用';
    if (product.sourceStatus === '删除') return '已删除';
  } else if (product.sourceStatus === '回收站' || product.sourceStatus === '彻底删除') {
    return '已删除';
  }
}

export function unavailableHint(product: Product): string | undefined {
  if (product.sourceStatus === '回收站') return '该商品已放入回收站';
  const state = unavailableState(product);
  return state && '该商品' + state;
}

export const products: Product[] = [
  { id: '812003', name: '云白岩板餐桌', kind: '成品现货', storeCategoryId: 111, sourceStatus: '已上架', price: [1980, 2380], image: tableImage },
  { id: '812019', name: '米白软包餐椅', kind: '成品现货', storeCategoryId: 112, sourceStatus: '已上架', price: [360, 360], image: chairImage },
  { id: '720016', name: '五金桌腿', kind: '配件', storeCategoryId: 211, sourceStatus: '仓库中', price: null, icon: 'component-grid' },
  { id: '720028', name: '羊毛毡脚垫', kind: '配件', storeCategoryId: 225, sourceStatus: '回收站', price: [8, 8], icon: 'layers', archivedTag: '已停用' },
  { id: '810032', name: '黄铜拉手', kind: '配件', storeCategoryId: 212, sourceStatus: '仓库中', price: [32, 32], icon: 'component-grid' },
  { id: '630001', name: '上门安装', kind: '服务', sourceStatus: '启用', price: [120, 120], icon: 'tools' },
  { id: '630012', name: '同城配送', kind: '服务', sourceStatus: '启用', price: [80, 80], icon: 'vehicle' },
  { id: '630018', name: '桌架拆装', kind: '服务', sourceStatus: '删除', price: null, icon: 'tools' },
];

const additionalProducts: Product[] = [
  { id: '812057', name: '胡桃色实木备用餐椅', kind: '成品现货', storeCategoryId: 112, sourceStatus: '彻底删除', price: [480, 480], image: chairImage },
  { id: '630022', name: '入户搬运', kind: '服务', sourceStatus: '停用', price: [60, 60], icon: 'vehicle' },
  { id: '812041', name: '云白岩板伸缩餐桌', kind: '成品现货', storeCategoryId: 111, sourceStatus: '已上架', price: [2380, 2980], image: tableImage },
  { id: '720041', name: '可调节金属桌腿', kind: '配件', storeCategoryId: 211, sourceStatus: '仓库中', price: [90, 90], icon: 'component-grid' },
  { id: '720042', name: '亚麻编织隔热餐垫', kind: '配件', storeCategoryId: 221, sourceStatus: '已上架', price: [28, 48], icon: 'layers' },
  { id: '720043', name: '硅胶静音椅脚套', kind: '配件', storeCategoryId: 222, sourceStatus: '已上架', price: [12, 12], icon: 'component-grid' },
  { id: '720044', name: '桌面防滑定位垫', kind: '配件', storeCategoryId: 223, sourceStatus: '仓库中', price: [16, 16], icon: 'layers' },
  { id: '720045', name: '透明防撞护角', kind: '配件', storeCategoryId: 224, sourceStatus: '已售完', price: [18, 18], icon: 'component-grid' },
  { id: '720046', name: '备用安装螺丝包', kind: '配件', storeCategoryId: 213, sourceStatus: '已上架', price: [9, 9], icon: 'component-grid' },
];
export const selectedProducts = [...products, ...additionalProducts];
export const longNameTable: StockProduct = {
  id: '812065', name: '云白岩板伸缩餐桌（加厚圆角台面、深灰双柱桌脚，适配六至八人用餐）',
  kind: '成品现货', storeCategoryId: 111, sourceStatus: '已上架', price: [2980, 2980], image: tableImage,
};
export function sampleBundles(selected: boolean, inventory: Product[]): Bundle[] {
  const catalog = new Map(inventory.map(product => [product.id, product]));
  function makeBundle(id: number, createdAt: string, shelf: Shelf, entries: [string, number][]): Bundle {
    return { id, createdAt, shelf, members: entries.map(([key, quantity]) => ({ product: catalog.get(key)!, quantity })) };
  }
  const original = [
    makeBundle(1, '2026-11-24T02:18:49.000Z', 'selling', [['812003', 1], ['812019', 4], ['630001', 1]]),
    makeBundle(2, '2026-11-25T06:32:10.000Z', 'selling', [['812003', 1], ['812019', 6]]),
    makeBundle(3, '2026-11-24T00:41:27.000Z', selected ? 'warehouse' : 'selling', selected
      ? [['720016', 2], ['630018', 1], ['812057', 1]] : [['720016', 2], ['630018', 1]]),
    makeBundle(4, '2026-11-23T08:16:38.000Z', 'selling', selected ? [['630012', 1], ['630001', 1], ['630022', 1]] : [['630012', 1], ['630001', 1]]),
    makeBundle(5, '2026-11-22T01:06:05.000Z', 'selling', [['812019', 2], ['720028', 8]]),
    makeBundle(6, '2026-11-20T09:30:00.000Z', 'warehouse', [['812003', 1], ['630012', 1]]),
  ];
  if (!selected) return original;
  const dining = makeBundle(8, '2026-11-26T07:42:18.000Z', 'selling', [
    ['812041', 1], ['812019', 4], ['720041', 4], ['720042', 4], ['720043', 4],
    ['720044', 2], ['720045', 4], ['720046', 1], ['630012', 1], ['630001', 1],
  ]);
  return [
    dining, ...original, makeBundle(9, '2026-11-21T07:45:01.000Z', 'recycle', [['812019', 2], ['630001', 1]]),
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

const numberFormat = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rangeSeparator = variant === '01' ? '～' : '–';
export const missingPriceText = '缺价';
export function formatAmount(min: number, max = min, separator = rangeSeparator): string {
  const start = numberFormat.format(min);
  const end = numberFormat.format(max);
  return start === end ? start : start + separator + end;
}
export function money(price: Price | null): string {
  return '¥' + (price ? formatAmount(...price) : missingPriceText);
}
export function summary(members: Member[]) {
  return members.map(({ product, quantity }) => product.name + ' ×' + quantity).join('、');
}
export function membership(members: Member[]) {
  return members.map(member => member.product.id).sort().join(',');
}
