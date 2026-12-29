import { request } from './http';
import { logQuery, type PricingLogQuery, type PricingLogRow, type PricingLogDetail } from './catalogPricingLogs';
import type { CostKind } from './purchaseCostPages';
import type { DetailRow } from '@/pages/finished-stock/pricing/sheet-data';
import type { SlabDetail } from '@/pages/slab/pricing/sheet-data';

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

export type CostDetail = (DetailRow & { labels: Record<string, string> }) | { slab: SlabDetail };

export function getCostDetail(kind: CostKind, row: Pick<CostRecord, 'productId' | 'id'>, signal: AbortSignal) {
  return request<CostDetail>(`/admin/purchase-costs/${kind}/products/${row.productId}/items/${row.id}`, { signal });
}

export function saveCosts(kind: CostKind, edits: CostEdit[]) {
  return request<number>('/admin/purchase-costs/' + kind, { method: 'PUT', body: JSON.stringify(edits) });
}

export function purchaseCostLogs(kind: CostKind) {
  const endpoint = '/admin/purchase-costs/' + kind + '/logs';
  return {
    list(filter: PricingLogQuery) {
      return request<{ records: PricingLogRow[]; total: number; photos: Record<number, string> }>(
        endpoint + '?' + logQuery(filter),
      );
    },
    async detail(row: PricingLogRow): Promise<PricingLogDetail> {
      const { before, after } = await request<{ before: number | null; after: number }>(endpoint + '/' + row.id);
      const value = (amount: number) => ({ amount, rate: null, source: null });
      return { ...row, changes: [{ field: '成本价', before: before == null ? null : value(before), after: value(after) }] };
    },
  };
}
