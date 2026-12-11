import table from '../bundle-home/assets/dining-table.jpg';
import chair from '../bundle-home/assets/dining-chair.jpg';
import edge from '../bundle-home/assets/table-edge.jpg';

export type ProductKind = '成品' | '配件' | '服务';
export type Picture = { url: string; previewCrop?: string } | { sprite: number } | { icon: 'install' | 'delivery' | 'product' };

export interface Spec {
  id: string;
  values: string[];
  cents: number;
  stock: number | null;
}

export interface Product {
  id: string;
  storeId: string;
  name: string;
  kind: ProductKind;
  state: 'listed' | 'warehouse' | 'enabled' | 'disabled';
  category?: string;
  picture: Picture;
  specs: Spec[];
}

export interface ManualEntry {
  kind: ProductKind;
  name: string;
  specification: string;
  unit: string;
  quantity: number;
  cents: number;
}

export interface OrderLine extends Omit<ManualEntry, 'unit'> {
  id: string;
  specId?: string;
  unit?: string;
  picture: Picture;
  quantityLimit?: number;
  fixedQuantity?: boolean;
  customized?: boolean;
  customizationNote?: string;
}

const spec = (id: string, values: string[], cents: number, stock: number | null): Spec => ({ id, values, cents, stock });
const currentStoreId = 'example-store';

const products: Product[] = [
  {
    id: '812003', name: '云白岩板餐桌', kind: '成品', state: 'listed', category: '餐桌', picture: { url: table, previewCrop: '21%' },
    storeId: currentStoreId,
    specs: [
      spec('812003-01', ['1.4 m', '云白'], 198000, 12),
      spec('812003-02', ['1.6 m', '云白'], 218000, 6),
      spec('812003-03', ['1.6 m', '浅灰'], 219000, 4),
      spec('812003-04', ['1.8 m', '云白'], 238000, 0),
    ],
  },
  {
    id: '812019', name: '米白软包餐椅', kind: '成品', state: 'listed', category: '餐椅', picture: { url: chair, previewCrop: '23%' },
    storeId: currentStoreId,
    specs: [
      spec('812019-01', ['米白'], 36000, 24),
      spec('812019-02', ['暖灰'], 38000, 18),
    ],
  },
  {
    id: '810032', name: '黄铜拉手', kind: '配件', state: 'listed', category: '拉手', picture: { sprite: 1 },
    storeId: currentStoreId,
    specs: [
      spec('810032-01', ['96 mm'], 3200, 32),
      spec('810032-02', ['128 mm'], 3800, 16),
    ],
  },
  {
    id: '812041', name: '云白岩板伸缩桌', kind: '成品', state: 'listed', category: '餐桌', picture: { url: edge, previewCrop: '20%' },
    storeId: currentStoreId,
    specs: [
      spec('812041-01', ['1.6 m'], 238000, 4),
      spec('812041-02', ['1.8 m'], 268000, 3),
      spec('812041-03', ['1.4 m'], 218000, 5),
      spec('812041-04', ['2.0 m'], 298000, 2),
      spec('812041-05', ['1.4 m', '浅灰'], 222000, 5),
      spec('812041-06', ['1.6 m', '浅灰'], 242000, 6),
      spec('812041-07', ['1.8 m', '浅灰'], 272000, 3),
      spec('812041-08', ['2.0 m', '浅灰'], 302000, 2),
      spec('812041-09', ['1.4 m', '暖白'], 228000, 4),
      spec('812041-10', ['1.6 m', '暖白'], 248000, 3),
      spec('812041-11', ['1.8 m', '暖白'], 278000, 4),
      spec('812041-12', ['2.0 m', '暖白'], 308000, 2),
      spec('812041-13', ['2.2 m', '云白'], 328000, 3),
    ],
  },
  {
    id: '720016', name: '五金桌腿', kind: '配件', state: 'listed', category: '桌腿', picture: { sprite: 0 },
    storeId: currentStoreId,
    specs: [
      spec('720016-01', ['720 mm'], 9000, 28),
      spec('720016-02', ['750 mm'], 9600, 12),
    ],
  },
  {
    id: '720042', name: '亚麻编织隔热餐垫', kind: '配件', state: 'listed', category: '餐垫', picture: { sprite: 3 },
    storeId: currentStoreId,
    specs: [
      spec('720042-01', ['30 cm'], 2800, 22),
      spec('720042-02', ['38 cm'], 4800, 15),
    ],
  },
  {
    id: '630001', name: '上门安装', kind: '服务', state: 'enabled', picture: { icon: 'install' },
    storeId: currentStoreId,
    specs: [spec('630001-01', ['单次服务'], 12000, null)],
  },
  {
    id: '630012', name: '同城配送', kind: '服务', state: 'enabled', picture: { icon: 'delivery' },
    storeId: currentStoreId,
    specs: [spec('630012-01', ['单次服务'], 8000, null)],
  },
  {
    id: '720045', name: '透明防撞护角', kind: '配件', state: 'listed', category: '护角', picture: { sprite: 6 },
    storeId: currentStoreId,
    specs: [spec('720045-01', ['四只装'], 1800, 0)],
  },
  {
    id: '720041', name: '可调节金属桌腿', kind: '配件', state: 'warehouse', category: '桌腿', picture: { sprite: 2 },
    storeId: currentStoreId,
    specs: [spec('720041-01', ['720 mm'], 9000, 9)],
  },
  {
    id: '630021', name: '家具保养', kind: '服务', state: 'disabled', picture: { icon: 'install' },
    storeId: currentStoreId,
    specs: [spec('630021-01', ['单次服务'], 10000, null)],
  },
  {
    id: '812099', name: '云白岩板圆桌', kind: '成品', state: 'listed', category: '餐桌', picture: { url: table },
    storeId: 'another-example-store',
    specs: [spec('812099-01', ['1.2 m'], 218000, 5)],
  },
];

const storeProducts = products.filter((product) => product.storeId === currentStoreId);
export const productsById = new Map(storeProducts.map((product) => [product.id, product]));
export const specsById = new Map(storeProducts.flatMap((product) => product.specs.map((item) => [item.id, { product, spec: item }] as const)));

export const demoKeyword = '云白岩板';

const moneyFormat = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });
export const money = (cents: number) => moneyFormat.format(cents / 100);
export const specName = (item: Spec) => item.values.join(' / ');
export const maxQuantity = (item: Spec) => item.stock ?? 1;

export function catalogOrderLine(specId: string, quantity = 1): OrderLine | undefined {
  const item = specsById.get(specId);
  if (!item) return;
  const { product, spec } = item;
  return {
    id: spec.id,
    specId: spec.id,
    kind: product.kind,
    name: product.name,
    specification: specName(spec),
    picture: product.picture,
    cents: spec.cents,
    quantity,
    quantityLimit: maxQuantity(spec),
    fixedQuantity: spec.stock === null,
  };
}

export const initialOrder = [
  catalogOrderLine('812003-01'),
  catalogOrderLine('812019-01', 2),
  catalogOrderLine('630001-01'),
].filter((line): line is OrderLine => line !== undefined);

export interface Query {
  keyword: string;
  productId?: string;
}

export const defaultQuery = (): Query => ({ keyword: '' });

export function filterCatalog(query: Query): Product[] {
  const keyword = query.keyword.trim().toLowerCase();
  return storeProducts.filter((product) => {
    const eligible = product.kind === '服务' ? product.state === 'enabled' : product.state === 'listed';
    if (!eligible) return false;
    if (product.specs.every((item) => item.stock === 0)) return false;
    return query.productId ? product.id === query.productId : product.id.includes(keyword) || product.name.toLowerCase().includes(keyword);
  });
}

// 示例套装只记录商品成员，订单仍从这些商品的可售规格中挑选。
const exampleBundleProducts = [
  ['812003', '720042', '630012'],
];

export function pairingProductsFor(productId: string): Product[] {
  const related = new Set(exampleBundleProducts.filter((members) => members.includes(productId)).flat());
  related.delete(productId);
  return related.size ? filterCatalog(defaultQuery()).filter((product) => related.has(product.id)) : [];
}
