import { storeEditVersions, type StoreProductSelection } from './storeProductSelection';
import type { CatalogSpecHistory } from './catalogSpecChanges';
import type { ProductUpstreamState } from '@/services/productUpstreamStates';
import type { WarehouseEntryInformation } from './warehouseEntry';
import { request } from './http';
import type { FinishedProductAttributeEntry, FinishedSpecDimension } from './finishedProducts';

export type StoreFinishedStatus = 'warehouse' | 'selling' | 'soldOut' | 'recycle';

export interface StoreSkuPrice {
  specImage?: import('./finishedProducts').SpecImage | null;
  skuId: number;
  label: string;
  stock: number;
  costPrice: number | null;
  guidePrice: number | null;
  salePrice: number | null;
  priceMode: 'auto' | 'manual';
  saleCoefficient: number | null;
  displayMode?: 'single' | 'layered';
  salesAttributes?: Record<string, string>;
  specGroupIds?: Record<string, string>;
  material?: string;
  lengthValue?: string;
  color?: string;
  sizeValue?: string;
}

export interface StoreFinishedProduct extends StoreProductSelection, WarehouseEntryInformation, CatalogSpecHistory {
  stateOperatorName?: string;
  stateOperatedAt?: string;

  attributeNames?: Record<string, string>;
  attributeDisplayOrder?: { product: string[]; sales: string[] };
  storeLevelName?: string | null;
  storeCategoryId: number | null;
  storeCategoryName: string;
  categoryCoefficient: number | null;
  name: string;
  merchantCode: string;
  status: Exclude<StoreFinishedStatus, 'soldOut'>;
  effectiveStatus: StoreFinishedStatus;
  upstreamStates?: ProductUpstreamState[];
  sourceUnavailable: boolean;
  sourceMessage?: string;
  totalStock: number;
  imageUrl?: string;
  imageUrls: string[];
  videoUrl?: string;
  detail?: string;
  categoryId?: number;
  categoryName?: string;
  attributes: FinishedProductAttributeEntry[];
  specDimensions: FinishedSpecDimension[];
  skus: StoreSkuPrice[];
  createdByName?: string;
  createdAt?: string;
}

export interface StorePoolCategory {
  id: number;
  parentId?: number | null;
  name: string;
}

export const listStoreFinishedCategories = () => request<StorePoolCategory[]>(`${base}/categories`);

export interface StoreFinishedLog {
  id: number;
  productId: number;
  productName: string;
  operationType: string;
  operationSummary: string;
  beforeStatus?: string;
  afterStatus?: string;
  changeDetails?: string;
  operatorName: string;
  operatedAt: string;
}

const base = '/admin/store-accessory-products';
const json = (body: unknown) => JSON.stringify(body);

export const listStoreFinishedProducts = () => request<StoreFinishedProduct[]>(base);
export const getStoreFinishedProduct = (id: number) => request<StoreFinishedProduct>(`${base}/${id}`);
export const changeStoreFinishedStatus = (product: StoreProductSelection, target: string, reason?: string, detail?: string) =>
  request<StoreFinishedProduct>(`${base}/${product.productId}/status`, {
    method: 'PUT',
    headers: { 'X-Edit-Version': product.editVersion },
    body: json({
      target: target === 'offShelf' ? 'warehouse' : target,
      operation: target === 'offShelf' ? 'offShelf' : undefined,
      reason,
      detail,
    }),
  });
export const changeStoreFinishedStatusBatch = (products: StoreProductSelection[], target: string, reason?: string, detail?: string) =>
  request<StoreFinishedProduct[]>(`${base}/status/batch`, {
    method: 'PUT',
    body: json({
      ids: products.map(p => p.productId),
      editVersions: storeEditVersions(products),
      target: target === 'offShelf' ? 'warehouse' : target,
      operation: target === 'offShelf' ? 'offShelf' : undefined,
      reason,
      detail,
    }),
  });
export const purgeStoreFinishedProduct = (product: StoreProductSelection) =>
  request<boolean>(`${base}/${product.productId}`, { method: 'DELETE', headers: { 'X-Edit-Version': product.editVersion } });
export const purgeStoreFinishedProducts = (products: StoreProductSelection[]) =>
  request<boolean>(`${base}/batch`, { method: 'DELETE', body: json({ productIds: products.map(p => p.productId), editVersions: storeEditVersions(products) }) });
export const clearStoreFinishedRecycle = () => request<boolean>(`${base}/recycle`, { method: 'DELETE' });
export interface StoreFinishedEditCategory {
  id: number;
  parentId: number | null;
  name: string;
  status: string;
  coefficient: number | null;
}
export const listStoreCategories = () => request<StoreFinishedEditCategory[]>(`${base}/list/categories`);
export const setStoreCategories = (products: StoreProductSelection[], categoryId: number, tab: string) =>
  request<import('./operationsBatchShelf').BatchShelfResult>(`${base}/batch-set-category`, {
    method: 'POST',
    body: json({ ids: products.map(p => p.productId), categoryId, tab, editVersions: storeEditVersions(products) }),
  });

export const listStoreFinishedEditCategories = (id: number) =>
  request<StoreFinishedEditCategory[]>(`${base}/${id}/edit-categories`);
export const saveStoreFinishedEdit = (
  product: StoreProductSelection,
  payload: {
    storeCategoryId?: number | null;
    expectedSpecRevision?: number;
    removedSkuIds?: number[];
    skus: { skuId: number; salePrice: number | null; priceMode: 'auto' | 'manual'; saleCoefficient: number | null; preservePricing?: boolean }[];
  },
) => request<StoreFinishedProduct>(`${base}/${product.productId}`, {
  method: 'PUT', headers: { 'X-Edit-Version': product.editVersion }, body: json(payload),
});
export interface StoreFinishedLogFilter {
  keyword: string;
  operationType: string;
  operatorName: string;
  startDate: string;
  endDate: string;
  page: number;
  pageSize: number;
}
export const listStoreFinishedLogs = (filter: StoreFinishedLogFilter) => {
  const query = new URLSearchParams();
  Object.entries(filter).forEach(([key, value]) => {
    if (value !== '') query.set(key, String(value));
  });
  return request<{ records: StoreFinishedLog[]; total: number }>(`${base}/operation-logs?${query}`);
};
export const getStoreFinishedLog = (id: number) => request<StoreFinishedLog>(`${base}/operation-logs/${id}`);

export const checkStoreProductShelf = (id: number) => request<boolean>(`${base}/${id}/shelf-check`);
