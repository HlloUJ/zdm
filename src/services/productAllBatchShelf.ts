import { ApiError, request } from './http';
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

export async function recoverSupplyProducts(
  resource: 'finished-products' | 'accessory-products',
  ids: number[],
  source: 'soldOut' | 'recycle',
  target: 'warehouse' | 'selling',
): Promise<BatchShelfResult> {
  try {
    const result = await request<BatchShelfResult>(`/admin/${resource}/source-recovery`, {
      method: 'POST',
      body: JSON.stringify({ ids, source, target }),
    });
    const expected = new Set(ids);
    if (result?.total !== expected.size || !Array.isArray(result.failures) ||
        result.failureCount !== result.failures.length || result.successCount !== result.total - result.failureCount ||
        result.failures.some((failure) => !expected.delete(failure.id) || !failure.reason?.trim())) {
      throw new Error('商品操作结果不完整');
    }
    return result;
  } catch (error) {
    // A lost response says nothing about which independent transactions committed.
    const rejected = error instanceof ApiError && [400, 401, 403, 404, 409, 422].includes(error.status);
    const code = rejected ? 'REJECTED' : 'UNKNOWN';
    const reason = rejected ? error.message : '未收到完整操作结果，请刷新列表核实商品状态后再操作。';
    return {
      total: ids.length, successCount: 0, failureCount: rejected ? ids.length : 0,
      failures: ids.map((id) => ({ id, code, reason })),
    };
  }
}
