import { request } from '@/services/http';
import type { CenterCategory } from '@/services/storeSelectionCenter';
import { isStockProduct, type Bundle, type BundleBatchAction, type Member, type Product, type Shelf } from './bundleModel';

const base = '/admin/store-bundles';
export type Tab = Shelf | 'all';
export interface Results {
  bundles: Bundle[];
  hits: { product: Product; matches: Bundle[] }[];
  total: number;
  counts: Record<Tab, number>;
}
export const getPage = (tab: Tab, keyword: string, member: string, page: number, pageSize: number) =>
  request<{ context: string; page: Results }>(
    base + '/page?' + new URLSearchParams({ tab, keyword, member, page: String(page), pageSize: String(pageSize) }),
  );
export const suggest = (tab: Tab, keyword: string) =>
  request<Product[]>(base + '/suggestions?' + new URLSearchParams({ tab, keyword }));
export function withMountedCategoryNames(products: Product[], categories: CenterCategory[]): Product[] {
  const names = { finished: new Map<number, string>(), accessory: new Map<number, string>() };
  for (const category of categories) names[category.type].set(category.id, category.name);
  return products.map((product) => {
    if (!isStockProduct(product)) return product;
    const type = product.kind === '成品现货' ? 'finished' : 'accessory';
    const id = product.storeCategoryId;
    return { ...product, categoryName: id == null ? null : names[type].get(id) ?? null };
  });
}

export async function getCatalog(creating: boolean) {
  const catalog = await request<{ context: string; categories: CenterCategory[]; products: Product[] }>(
    base + (creating ? '/catalog?creating=true' : '/catalog'),
  );
  return { ...catalog, products: withMountedCategoryNames(catalog.products, catalog.categories) };
}
export const saveBundle = (context: string, id: number | undefined, members: Member[]) =>
  request<number>(base + '/save', {
    method: 'POST',
    body: JSON.stringify({ context, id, members: members.map((m) => ({ id: m.product.id, quantity: m.quantity })) }),
  });
export const actOnBundles = (context: string, action: BundleBatchAction, ids: number[]) =>
  request<{
    successCount: number;
    failures: { id: number; reason: string }[];
  }>(base + '/actions', { method: 'POST', body: JSON.stringify({ context, action, ids }) });
