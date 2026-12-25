import type { PricingProgress } from '@/services/catalogPricing';
import type { ProductUpstreamState } from '@/services/productUpstreamStates';
import type { WarehouseEntryInformation } from './warehouseEntry';
import { ApiError, request } from './http';
import type { BatchShelfResult } from './operationsBatchShelf';
import { releaseTemporaryMedia, uploadMedia, type MediaResource } from './media';

export type SlabStatus = 'warehouse' | 'selling' | 'soldOut' | 'recycle';
export type SlabPublishTargetStatus = Extract<SlabStatus, 'warehouse' | 'selling'>;
export type SlabPublisherType = '平台发布' | '接口获取';
export interface SlabPrice {
  storeLevelId: number;
  storeLevelName?: string;
  priceCoefficient: number;
  costPrice: number;
  price: number;
  priceSource?: 'auto' | 'manual';
  sourceConfigurationId?: number;
  manualUpdatedByName?: string;
  manualUpdatedByAccountId?: number;
  manualUpdatedAt?: string;
}

export interface SlabOffShelfRecord {
  id: number;
  slabId: number;
  standardReason: string;
  detailReason?: string;
  offShelvedAt: string;
  offShelvedByName: string;
  offShelvedByAccountId?: number;
}

export interface SlabRecord extends PricingProgress, WarehouseEntryInformation {
  stateOperatorName?: string;
  stateOperatedAt?: string;

  sourceStatus?: 'warehouse' | 'selling' | 'soldOut' | 'recycle' | 'purged';
  upstreamStates?: ProductUpstreamState[];
  effectiveStatus?: string;
  localStatus?: string;
  sourceUnavailable?: boolean;
  sourceMessage?: string;
  operationsSnapshotMissing?: boolean;
  operationsDeleted?: boolean;
  sourceOffShelfRecords?: SlabOffShelfRecord[];
  stock?: number;
  id: number;
  supplierId?: number;
  varietyId?: number;
  originId?: number;
  textureId?: number;
  colorId?: number;
  gradeId?: number;
  name: string;
  serialNo: string;
  blockNo?: string | null;
  warehouse?: string;
  publisherType?: SlabPublisherType;
  mainImageMediaId?: number;
  scanImageMediaId?: number;
  designImageMediaId?: number;
  videoMediaId?: number;
  videoCoverMediaId?: number;
  mainImageUrl?: string;
  scanImageUrl?: string;
  designImageUrl?: string;
  videoUrl?: string;
  videoCoverUrl?: string;
  createdByName?: string;
  createdByAccountId?: number;
  originName?: string;
  varietyName?: string;
  supplierName?: string;
  lengthMm?: number;
  widthMm?: number;
  thicknessMm?: number;
  toleranceMm?: number;
  corner1LengthMm?: number;
  corner1WidthMm?: number;
  corner2LengthMm?: number;
  corner2WidthMm?: number;
  corner3LengthMm?: number;
  corner3WidthMm?: number;
  corner4LengthMm?: number;
  corner4WidthMm?: number;
  areaSquareMeter?: number;
  costPrice?: number;
  guidePrice?: number;
  guidePriceCoefficient?: number;
  guidePriceSource?: 'auto' | 'manual';
  markupPrices?: SlabPrice[];
  offShelfRecords?: SlabOffShelfRecord[];
  status?: SlabStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface SlabPayload {
  stock?: number;
  supplierId?: number;
  varietyId?: number;
  originId?: number;
  textureId?: number;
  colorId?: number;
  gradeId?: number;
  name: string;
  serialNo: string;
  blockNo?: string | null;
  warehouse?: string;
  publisherType?: SlabPublisherType;
  mainImageMediaId?: number;
  scanImageMediaId?: number;
  designImageMediaId?: number;
  videoMediaId?: number;
  videoCoverMediaId?: number;
  lengthMm?: number;
  widthMm?: number;
  thicknessMm?: number;
  toleranceMm?: number;
  corner1LengthMm?: number;
  corner1WidthMm?: number;
  corner2LengthMm?: number;
  corner2WidthMm?: number;
  corner3LengthMm?: number;
  corner3WidthMm?: number;
  corner4LengthMm?: number;
  corner4WidthMm?: number;
  areaSquareMeter?: number;
  costPrice?: number;
  guidePrice?: number;
  guidePriceCoefficient?: number;
  guidePriceSource?: 'auto' | 'manual';
  markupPrices?: SlabPrice[];
  status: SlabStatus;
}

export interface SlabPublishOption {
  id: number;
  label: string;
  description?: string;
  status: 'enabled' | 'disabled';
}

export interface SlabPublishColorCategoryOption extends SlabPublishOption {
  children: SlabPublishOption[];
}

export interface SlabPublishOptions {
  varieties: SlabPublishOption[];
  origins: SlabPublishOption[];
  textures: SlabPublishOption[];
  colorCategories: SlabPublishColorCategoryOption[];
  grades: SlabPublishOption[];
  suppliers: SlabPublishOption[];
  storeLevels: SlabPublishOption[];
}

export type SlabOperationType =
  | 'CREATE'
  | 'UPDATE'
  | 'PRICE_UPDATE'
  | 'SHELF'
  | 'OFF_SHELF'
  | 'RESTORE_WAREHOUSE'
  | 'RESTORE_RECYCLE'
  | 'RESTORE'
  | 'DELETE_TO_RECYCLE'
  | 'PHYSICAL_DELETE'
  | 'PURGE'
  | 'STATUS_UPDATE'
  | 'REENTRY'
  | 'SOURCE_SHELF'
  | 'SOURCE_SYNC';

export interface SlabOperationChange {
  before?: unknown;
  after?: unknown;
}

export interface SlabOperationLogRecord {
  id: number;
  slabId: number;
  slabSerialNo: string;
  slabName: string;
  publisherType: SlabPublisherType;
  operationType: SlabOperationType;
  operationSummary: string;
  beforeStatus?: SlabStatus;
  afterStatus?: SlabStatus;
  standardReason?: string;
  detailReason?: string;
  changeDetails?: string;
  operatorClientCode?: string | null;
  operationSource: 'MANUAL' | 'EXTERNAL_API' | 'SYSTEM' | 'SUPPLY_CHAIN';
  operatorName: string;
  operatorAccountId?: number;
  operatedAt: string;
}

export interface SlabOperationLogPage {
  records: SlabOperationLogRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SlabOperationLogQuery {
  keyword?: string;
  operationType?: SlabOperationType | '';
  operatorName?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  pageSize?: number;
}

export function resolveSlabPublishTargetStatus(activeStatus: SlabStatus): SlabPublishTargetStatus {
  return activeStatus === 'selling' ? 'selling' : 'warehouse';
}

export function getSlabDetail(id: number) {
  return request<SlabRecord>(`/admin/slabs/${id}`);
}

export function listSlabs() {
  return request<SlabRecord[]>('/admin/slabs');
}

export function getSlabPublishOptions() {
  return request<SlabPublishOptions>('/admin/slabs/form-options');
}

export function createSlab(payload: SlabPayload) {
  return request<SlabRecord>('/admin/slabs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function uploadSlabImage(file: File) {
  return uploadMedia('/admin/slabs/images', file);
}

export function releaseTemporarySlabMedia(mediaId: MediaResource['id']) {
  return releaseTemporaryMedia('/admin/slabs/images', mediaId);
}

export function updateSlab(id: number, payload: Omit<SlabPayload, 'status'> & { status?: SlabStatus }) {
  return request<SlabRecord>(`/admin/slabs/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function checkSlabAction(
  ids: number[],
  action: 'shelf' | 'offShelf' | 'restore' | 'delete' | 'purge' | 'clearRecycle',
) {
  return request<boolean>('/admin/slabs/action-check', {
    method: 'POST',
    body: JSON.stringify({ ids, action }),
  });
}

export function updateSlabStatuses(ids: number[], status: SlabStatus | 'offShelf', reason?: string, detail?: string) {
  return request<boolean>('/admin/slabs/batch-status', {
    method: 'PUT',
    body: JSON.stringify({
      ids,
      status: status === 'offShelf' ? 'warehouse' : status,
      operation: status === 'offShelf' ? 'offShelf' : undefined,
      reason,
      detail,
    }),
  });
}

export function removeSlab(id: number, payload: { reason?: string; detail?: string } = {}) {
  return request<boolean>(`/admin/slabs/${id}/delete`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listSlabOperationLogs(query: SlabOperationLogQuery = {}) {
  const search = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== '') search.set(key, String(value));
  });
  const queryString = search.toString();
  const suffix = queryString ? `?${queryString}` : '';
  return request<SlabOperationLogPage>(`/admin/slabs/operation-logs${suffix}`);
}

export function deleteSlab(id: number) {
  return request<boolean>(`/admin/slabs/${id}`, {
    method: 'DELETE',
  });
}

export function deleteSlabs(ids: number[]) {
  return request<boolean>('/admin/slabs/batch-purge', {
    method: 'DELETE',
    body: JSON.stringify(ids),
  });
}

export function clearRecycleSlabs() {
  return request<number>('/admin/slabs/clear-recycle', {
    method: 'DELETE',
  });
}

export async function restoreSupplySlabs(ids: number[], allowSoldOut: boolean): Promise<BatchShelfResult> {
  try {
    const result = await request<BatchShelfResult>('/admin/slabs/source-recovery', {
      method: 'POST',
      body: JSON.stringify({ ids, allowSoldOut }),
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
