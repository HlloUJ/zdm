export type Picture = { url: string } | { icon: 'install' };
export type ProductKind = '成品现货' | '配件' | '服务';

export interface Spec {
  id: string;
  values: string[];
  cents: number | null;
  stock: number | null;
  specImageUrl?: string | null;
}

export interface Product {
  id: string;
  displayId: string;
  kind: ProductKind;
  name: string;
  category: string | null;
  imageUrl?: string | null;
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
  lineId?: string;
  copiedLineId?: string;
  manualEntry?: boolean;
  productId?: string;
  specId?: string;
  kind?: ProductKind;
  picture: Picture;
  quantity: number;
  quantityLimit?: number;
  imageUrl?: string | null;
  specImageUrl?: string | null;
  issue?: {
    reason: string;
    available: number | null;
    deleted?: boolean;
    update?: {
      reason: string;
      name: string;
      specification: string;
      imageUrl: string | null;
      specImageUrl: string | null;
      cents: number;
      stock: number | null;
    } | null;
  };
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
export const maxQuantity = (spec: Spec) => spec.cents == null ? 0 : spec.stock ?? 1;
export const defaultQuery = (): Query => ({ keyword: '' });

export function catalogOrderLine(product: Product, spec: Spec): OrderLine {
  if (spec.cents == null || maxQuantity(spec) <= 0) throw new Error('该规格已不可售');
  return {
    id: spec.id,
    productId: product.id,
    specId: spec.id,
    kind: product.kind,
    name: product.name,
    specification: specName(spec),
    imageUrl: product.imageUrl,
    specImageUrl: spec.specImageUrl,
    picture: spec.specImageUrl ? { url: spec.specImageUrl } : product.picture,
    cents: spec.cents,
    quantity: 1,
    quantityLimit: maxQuantity(spec),
    fixedQuantity: spec.stock === null,
  };
}
