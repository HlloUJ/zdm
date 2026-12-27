import { request } from './http';
import type { CostKind } from './purchaseCostPages';

export interface CostRecord {
  id: number;
  productId: number;
  name: string;
  label: string | null;
  serialNo: string | null;
  lengthMm: number | null;
  widthMm: number | null;
  thicknessMm: number | null;
  costPrice: number | null;
  revision: number;
  modifiedBy: string | null;
  modifiedAt: string | null;
}

export interface CostPage {
  records: CostRecord[];
  photos: Record<number, string>;
  total: number;
  missing: number;
  page: number;
}

export interface CostEdit {
  id: number;
  productId: number;
  revision: number;
  previous: number | null;
  costPrice: number;
}

export function listCosts(kind: CostKind, keyword: string, missing: boolean, page: number, size: number, signal: AbortSignal) {
  const params = new URLSearchParams({
    keyword: keyword.trim(), missing: String(missing), page: String(page), pageSize: String(size),
  });
  return request<CostPage>('/admin/purchase-costs/' + kind + '?' + params, { signal });
}

export function saveCosts(kind: CostKind, edits: CostEdit[]) {
  return request<number>('/admin/purchase-costs/' + kind, { method: 'PUT', body: JSON.stringify(edits) });
}
