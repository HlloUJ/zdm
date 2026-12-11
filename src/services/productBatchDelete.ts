import { request } from './http';
import type { AllBatchShelfResource } from './productAllBatchShelf';
import type { BatchShelfResult } from './operationsBatchShelf';
export async function deleteProductsBatch(
  resource: AllBatchShelfResource,
  ids: number[],
  editVersions?: Record<number, string>,
): Promise<BatchShelfResult> {
  return request<BatchShelfResult>(`/admin/${resource}/batch-delete`, {
    method: 'POST',
    body: JSON.stringify({ ids, editVersions }),
  });
}
