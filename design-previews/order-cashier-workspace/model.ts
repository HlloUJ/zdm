import table from '../bundle-home/assets/dining-table.jpg';
import chair from '../bundle-home/assets/dining-chair.jpg';
import edge from '../bundle-home/assets/table-edge.jpg';

export const kinds = ['全部', '成品', '配件', '套装', '服务'] as const;
export type CatalogKind = (typeof kinds)[number];
export type ProductKind = Exclude<CatalogKind, '全部'>;
export type PlanId = '01' | '02' | '03' | '04' | '05';

export const plans: { id: PlanId; name: string }[] = [
  { id: '01', name: '卡片下展开' },
  { id: '02', name: '右侧抽屉' },
  { id: '03', name: '三栏工作台' },
  { id: '04', name: '拖入后选规格' },
  { id: '05', name: '多规格批量录入' },
];

export type Picture = { url: string } | { sprite: number } | { icon: 'install' | 'delivery' } | { bundle: string[] };

export interface Spec {
  id: string;
  values: string[];
  cents: number;
  stock: number | null;
}

export interface Product {
  id: string;
  name: string;
  kind: ProductKind;
  state: 'listed' | 'warehouse' | 'enabled' | 'disabled';
  category?: string;
  picture: Picture;
  dimensions: string[];
  specs: Spec[];
}

export interface Selection {
  specId: string;
  quantity: number;
}

export interface OrderLine extends Selection {
  product: Product;
  spec: Spec;
}

const spec = (id: string, values: string[], cents: number, stock: number | null): Spec => ({ id, values, cents, stock });

export const products: Product[] = [
  {
    id: '812003', name: '云白岩板餐桌', kind: '成品', state: 'listed', category: '餐桌', picture: { url: table },
    dimensions: ['长度', '台面颜色'], specs: [
      spec('812003-01', ['1.4 m', '云白'], 198000, 12),
      spec('812003-02', ['1.6 m', '云白'], 218000, 6),
      spec('812003-03', ['1.6 m', '浅灰'], 219000, 4),
      spec('812003-04', ['1.8 m', '云白'], 238000, 0),
    ],
  },
  {
    id: '812019', name: '米白软包餐椅', kind: '成品', state: 'listed', category: '餐椅', picture: { url: chair },
    dimensions: ['面料颜色'], specs: [
      spec('812019-01', ['米白'], 36000, 24),
      spec('812019-02', ['暖灰'], 38000, 18),
    ],
  },
  {
    id: '810032', name: '黄铜拉手', kind: '配件', state: 'listed', category: '拉手', picture: { sprite: 1 },
    dimensions: ['孔距'], specs: [
      spec('810032-01', ['96 mm'], 3200, 32),
      spec('810032-02', ['128 mm'], 3800, 16),
    ],
  },
  {
    id: '960012', name: '岩板餐桌椅组合', kind: '套装', state: 'listed', picture: { bundle: [table, chair] },
    dimensions: ['组合'], specs: [spec('960012-01', ['一桌四椅'], 320000, 5)],
  },
  {
    id: '812041', name: '云白岩板伸缩桌', kind: '成品', state: 'listed', category: '餐桌', picture: { url: edge },
    dimensions: ['展开长度'], specs: [
      spec('812041-01', ['1.6 m'], 238000, 4),
      spec('812041-02', ['1.8 m'], 268000, 3),
    ],
  },
  {
    id: '720016', name: '五金桌腿', kind: '配件', state: 'listed', category: '桌腿', picture: { sprite: 0 },
    dimensions: ['高度'], specs: [
      spec('720016-01', ['720 mm'], 9000, 28),
      spec('720016-02', ['750 mm'], 9600, 12),
    ],
  },
  {
    id: '720042', name: '亚麻编织隔热餐垫', kind: '配件', state: 'listed', category: '餐垫', picture: { sprite: 3 },
    dimensions: ['直径'], specs: [
      spec('720042-01', ['30 cm'], 2800, 22),
      spec('720042-02', ['38 cm'], 4800, 15),
    ],
  },
  {
    id: '630001', name: '上门安装', kind: '服务', state: 'enabled', picture: { icon: 'install' },
    dimensions: ['服务'], specs: [spec('630001-01', ['单次服务'], 12000, null)],
  },
  {
    id: '630012', name: '同城配送', kind: '服务', state: 'enabled', picture: { icon: 'delivery' },
    dimensions: ['服务'], specs: [spec('630012-01', ['单次服务'], 8000, null)],
  },
  {
    id: '720045', name: '透明防撞护角', kind: '配件', state: 'listed', category: '护角', picture: { sprite: 6 },
    dimensions: ['包装'], specs: [spec('720045-01', ['四只装'], 1800, 0)],
  },
  {
    id: '720041', name: '可调节金属桌腿', kind: '配件', state: 'warehouse', category: '桌腿', picture: { sprite: 2 },
    dimensions: ['高度'], specs: [spec('720041-01', ['720 mm'], 9000, 9)],
  },
  {
    id: '630021', name: '家具保养', kind: '服务', state: 'disabled', picture: { icon: 'install' },
    dimensions: ['服务'], specs: [spec('630021-01', ['单次服务'], 10000, null)],
  },
];

export const productsById = new Map(products.map((product) => [product.id, product]));
export const specsById = new Map(products.flatMap((product) => product.specs.map((item) => [item.id, { product, spec: item }] as const)));

export const initialOrder: Selection[] = [
  { specId: '812003-01', quantity: 1 },
  { specId: '812019-01', quantity: 2 },
  { specId: '630001-01', quantity: 1 },
];

export const demoProduct = '812003';
export const demoSpec = '812003-02';

const moneyFormat = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });
export const money = (cents: number) => moneyFormat.format(cents / 100);
export const specName = (item: Spec) => item.values.join(' / ');
export const stockLabel = (item: Spec) => item.stock === null ? '不限库存' : item.stock === 0 ? '已售完' : String(item.stock);
export const maxQuantity = (item: Spec) => item.stock ?? 1;

type StockKind = '成品' | '配件';
export interface CategoryChoice {
  label: string;
  value: string;
  kind: StockKind;
  children?: CategoryChoice[];
}
export const categories: CategoryChoice[] = [
  { label: '成品', value: '成品', kind: '成品', children: [
    { label: '餐桌', value: '餐桌', kind: '成品' },
    { label: '餐椅', value: '餐椅', kind: '成品' },
  ] },
  { label: '配件', value: '配件', kind: '配件', children: [
    { label: '桌腿', value: '桌腿', kind: '配件' },
    { label: '拉手', value: '拉手', kind: '配件' },
    { label: '餐垫', value: '餐垫', kind: '配件' },
    { label: '护角', value: '护角', kind: '配件' },
  ] },
];
export const categoryChoices = (kind: CatalogKind) => categories.filter((category) => kind === '全部' || category.kind === kind);
export const categoryExists = (kind: CatalogKind, value: string) =>
  categoryChoices(kind).some((category) => category.value === value || category.children?.some((child) => child.value === value));

export interface Query {
  keyword: string;
  productId?: string;
  category: string;
  inStockOnly: boolean;
}

export const defaultQuery = (): Query => ({ keyword: '', category: '', inStockOnly: true });

export function filterCatalog(kind: CatalogKind, query: Query): Product[] {
  const keyword = query.keyword.trim().toLowerCase();
  return products.filter((product) => {
    const eligible = product.kind === '服务' ? product.state === 'enabled' : product.state === 'listed';
    if (!eligible || (kind !== '全部' && product.kind !== kind)) return false;
    if (query.inStockOnly && product.specs.every((item) => item.stock === 0)) return false;
    if (query.category && query.category !== product.category && query.category !== product.kind) return false;
    return query.productId ? product.id === query.productId : product.id.includes(keyword) || product.name.toLowerCase().includes(keyword);
  });
}
