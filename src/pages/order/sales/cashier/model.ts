export type Picture = { url: string } | { icon: 'install' };
export type ProductKind = '成品现货' | '配件' | '服务';

export interface Spec {
  id: string;
  values: string[];
  cents: number;
  stock: number | null;
}

export interface Product {
  id: string;
  displayId: string;
  kind: ProductKind;
  name: string;
  category: string | null;
  picture: Picture;
  specs: Spec[];
}

export interface ManualEntry {
  name: string;
  specification: string;
  cents: number;
  pictureUrl?: string;
  imageId?: number;
}

export interface OrderLine extends Omit<ManualEntry, 'pictureUrl'> {
  id: string;
  productId?: string;
  specId?: string;
  kind?: ProductKind;
  picture: Picture;
  quantity: number;
  quantityLimit?: number;
  fixedQuantity?: boolean;
  customized?: boolean;
}

export interface Query {
  keyword: string;
  productId?: string;
}

const moneyFormat = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });
export const money = (cents: number) => moneyFormat.format(cents / 100);
export const specName = (spec: Spec) => spec.values.join(' / ');
export const maxQuantity = (spec: Spec) => spec.stock ?? 1;
export const defaultQuery = (): Query => ({ keyword: '' });

export function catalogOrderLine(product: Product, spec: Spec): OrderLine {
  return {
    id: spec.id,
    productId: product.id,
    specId: spec.id,
    kind: product.kind,
    name: product.name,
    specification: specName(spec),
    picture: product.picture,
    cents: spec.cents,
    quantity: 1,
    quantityLimit: maxQuantity(spec),
    fixedQuantity: spec.stock === null,
  };
}
