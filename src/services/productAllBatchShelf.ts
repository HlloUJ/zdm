import { request } from './http';
import type { BatchShelfResult } from './operationsBatchShelf';
export type AllBatchShelfResource =
  'finished-products' | 'accessory-products' | 'slabs' | 'store-finished-products' | 'store-accessory-products';
export async function shelfProductsFromAll(
  resource: AllBatchShelfResource,
  ids: number[],
  editVersions?: Record<number, string>,
) {
  return request<BatchShelfResult>(`/admin/${resource}/all-batch-shelf`, {
    method: 'POST',
    body: JSON.stringify({ ids, editVersions }),
  });
}
