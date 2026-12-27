import cabinet from '../selection-grid/assets/02.jpg';
import mirror from '../selection-grid/assets/18.jpg';
import { catalogOrderLine, type Product, type Spec } from '@/pages/order/sales/cashier/model';

type Example = Spec & { deleted?: boolean };
function spec(id: string, values: string[], cents: number, stock: number, allowOversell: boolean): Example {
  return { id, values, cents, stock, allowOversell };
}

const products: (Omit<Product, 'specs'> & { specs: Example[] })[] = [
  {
    id: 'cabinet', name: '米色洞石一体盆浴室柜', displayId: '299594221054', kind: '成品现货',
    category: '成品现货 / 浴室柜', picture: { url: cabinet }, imageUrl: cabinet,
    specs: [
      spec('c1', ['800 mm', '左盆'], 2100000, 0, true),
      spec('c2', ['800 mm', '右盆'], 2100000, 0, false),
      spec('c3', ['800 mm', '中盆'], 2100000, 5, false),
      spec('c4', ['900 mm', '左盆'], 2100000, 1, false),
      spec('c5', ['900 mm', '右盆'], 2100000, 2, true),
      spec('c6', ['900 mm', '中盆'], 2100000, 3, true),
      spec('c7', ['1000 mm', '左盆'], 2100000, 4, false),
      spec('c8', ['1000 mm', '右盆'], 2100000, 5, true),
      { ...spec('c9', ['1000 mm', '中盆'], 2100000, 5, true), deleted: true },
    ],
  },
  {
    id: 'mirror', name: '浴室柜金属框挂镜', displayId: '299594221058', kind: '配件',
    category: '配件 / 挂镜', picture: { url: mirror }, imageUrl: mirror,
    specs: [
      spec('f1', ['铜色', '800 mm'], 36000, 0, true),
      spec('f2', ['银灰', '800 mm'], 36000, 0, false),
      spec('f3', ['香槟金', '800 mm'], 42000, 4, false),
      spec('f4', ['铜色', '900 mm'], 36000, 1, true),
      spec('f5', ['银灰', '900 mm'], 36000, 2, false),
      spec('f6', ['香槟金', '900 mm'], 42000, 2, true),
      { ...spec('f7', ['铜色', '1000 mm'], 42000, 0, false), deleted: true },
    ],
  },
];

export const catalog: Product[] = products.map(product => ({
  ...product,
  specs: product.specs.filter(item => !item.deleted),
}));

export function makeLine(item: Spec) {
  const product = catalog.find(product => product.specs.some(spec => spec.id === item.id))!;
  return { ...catalogOrderLine(product, item), spec: item };
}

export function sampleOrder() {
  const lines = catalog.flatMap(product => product.specs);
  return (['c4', 'c5', 'f4'] as const).map((id, index) => ({
    ...makeLine(lines.find(item => item.id === id)!),
    quantity: index === 0 ? 1 : 2,
  }));
}
