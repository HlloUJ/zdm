import { request } from './http';
import { formatProductDateTime } from '@/utils/formatProductDateTime';

export const pricingModules = {
  'finished-products': { title: '成品现货定价', prefix: 'supply-chain.finished-stock-pricing' },
  'accessory-products': { title: '配件定价', prefix: 'supply-chain.accessory-pricing' },
  slabs: { title: '大板定价', prefix: 'supply-chain.slab-pricing' },
};
export type PricingResource = keyof typeof pricingModules;
export type LoggedPrice = {
  amount: number | null;
  rate: number | null;
  source: 'auto' | 'manual' | null;
};
export type PricingLogRow = {
  id: number;
  productId: number;
  name: string;
  skuId?: number | null;
  label?: string | null;
  serialNo?: string | null;
  operatorName: string;
  operatedAt: string;
};
export type PricingLogDetail = PricingLogRow & {
  changes: { field: string; before: LoggedPrice | null; after: LoggedPrice | null }[];
};
export interface PricingLogQuery {
  keyword: string;
  operatorName: string;
  startDate?: string;
  endDate?: string;
  page: number;
  pageSize: number;
}

export const logMinute = (when: string) => formatProductDateTime(when).replaceAll('/', '-');
const money = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const yuan = (value: number | null) => value == null ? '未记录' : money.format(value);
export const logRate = (value: number | null) =>
  value == null ? '未记录' : Number(value.toFixed(2)) === value ? value.toFixed(2) : String(value);

export function logQuery(filter: PricingLogQuery) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) {
    if (value != null && value !== '') query.set(key, String(value));
  }
  return query;
}

export function catalogPricingLogs(resource: PricingResource) {
  const endpoint = '/admin/pricing-logs/' + resource;
  return {
    list(filter: PricingLogQuery) {
      const query = logQuery(filter);
      return request<{ records: PricingLogRow[]; total: number; photos?: Record<number, string> }>(endpoint + '?' + query);
    },
    detail(row: PricingLogRow) {
      const suffix = row.skuId == null ? '' : '?skuId=' + row.skuId;
      return request<PricingLogDetail>(endpoint + '/' + row.id + suffix);
    },
  };
}
