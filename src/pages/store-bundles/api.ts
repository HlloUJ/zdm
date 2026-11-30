import { request } from '@/services/http';
import type { CenterCategory } from '@/services/storeSelectionCenter';
import type { Bundle, BundleBatchAction, Member, Product, Shelf } from './bundleModel';

const base = '/admin/store-bundles';
export type Tab = Shelf | 'all';
export interface Results {
  bundles: Bundle[];
  hits: { product: Product; matches: Bundle[] }[];
  total: number;
  counts: Record<Tab, number>;
}
export const getPage = (tab: Tab, keyword: string, member: string, page: number) =>
  request<{ context: string; page: Results }>(
    base + '/page?' + new URLSearchParams({ tab, keyword, member, page: String(page) }),
  );
export const suggest = (tab: Tab, keyword: string) =>
  request<Product[]>(base + '/suggestions?' + new URLSearchParams({ tab, keyword }));
export const getCatalog = () =>
  request<{ context: string; categories: CenterCategory[]; products: Product[] }>(base + '/catalog');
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
export const relatedBundles = (type: string, id: number) => request<Bundle[]>(base + '/related/' + type + '/' + id);
