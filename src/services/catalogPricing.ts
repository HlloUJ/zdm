import { request } from './http';
import type { BatchShelfResult } from './operationsBatchShelf';

export type PricingStatus = 'pending' | 'priced';
export interface PricingProgress {
  pricingStatus?: PricingStatus;
  pricedCount?: number;
}

export const pricingTabs = [
  { value: 'all' as const, label: '全部' },
  { value: 'warehouse' as const, label: '待定价' },
  { value: 'selling' as const, label: '已定价' },
];

export const pricingScope = (tab: string) => tab === 'warehouse' ? 'pending' : tab === 'selling' ? 'priced' : 'all';
export const inPricingTab = (row: PricingProgress, tab: string) => tab === 'all' || row.pricingStatus === pricingScope(tab);
export const pricingLabel = (row: PricingProgress) => row.pricingStatus === 'priced' ? '已定价' : '待定价';
export const pricingColumn = {
  colKey: 'pricingStatus', title: '定价状态', width: 116,
  cell: (_: unknown, { row }: { row: Record<string, unknown> }) => pricingLabel(row),
};

type Resource = 'finished-products' | 'accessory-products' | 'slabs';
export function catalogPricing<T>(resource: Resource) {
  const url = `/admin/${resource}/pricing`;
  return {
    list: () => request<T[]>(url),
    detail: (id: number) => request<T>(`${url}/${id}`),
    save: (id: number, payload: unknown, batch = false) => request<T>(`${url}/${id}${batch ? '/batch' : ''}`, {
      method: 'PUT', body: JSON.stringify(payload),
    }),
    withdraw: (ids: number[], reason: string, detail?: string) =>
      request<BatchShelfResult>(`/admin/${resource}/batch-off-shelf`, {
        method: 'POST', body: JSON.stringify({ ids, reason, detail }),
      }),
  };
}
