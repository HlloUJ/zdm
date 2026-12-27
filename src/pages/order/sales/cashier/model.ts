import defaultProductImage from '@/pages/store-services/default-image.png';

export type Picture = { url: string } | { icon: 'install' };
export type ProductKind = '成品现货' | '配件' | '服务';

export interface Spec {
  id: string;
  values: string[];
  cents: number | null;
  stock: number | null;
  allowOversell?: boolean;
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
  stock?: number | null;
  allowOversell?: boolean;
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
      allowOversell?: boolean;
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
export const maxQuantity = (spec: Spec) => spec.cents == null ? 0 : spec.allowOversell ? 2147483647 : spec.stock ?? 1;
export const defaultQuery = (): Query => ({ keyword: '' });

export function quantityLocked(line: OrderLine) {
  if (line.fixedQuantity) return true;
  if (line.issue) return !line.issue.available && !line.issue.update;
  return !line.allowOversell && line.quantity === line.stock;
}

export function catalogPicture({ kind, imageUrl, specImageUrl }: Pick<OrderLine, 'kind' | 'imageUrl' | 'specImageUrl'>): Picture {
  const url = specImageUrl || imageUrl;
  if (url) return { url };
  return kind === '服务' ? { icon: 'install' } : { url: defaultProductImage };
}

export function catalogOrderLine(product: Product, spec: Spec): OrderLine {
  if (spec.cents == null || maxQuantity(spec) <= 0) throw new Error('该规格已不可售');
  const source = { kind: product.kind, imageUrl: product.imageUrl, specImageUrl: spec.specImageUrl };
  return {
    id: spec.id,
    productId: product.id,
    specId: spec.id,
    name: product.name,
    specification: specName(spec),
    ...source,
    picture: catalogPicture(source),
    cents: spec.cents,
    quantity: 1,
    stock: spec.stock,
    allowOversell: spec.allowOversell,
    quantityLimit: maxQuantity(spec),
    fixedQuantity: spec.stock === null,
  };
}
