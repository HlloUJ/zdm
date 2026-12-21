import type { Status } from '@/pages/order/status';
import { request } from './http';

export type SalesOrderWarning = 'restock' | 'late' | 'refund' | 'shipment' | 'payment';

export type ServiceStatus = 'not_started' | 'scheduling' | 'accepted' | 'in_progress' | 'completed';

export interface SalesOrderLine {
  sourceType: 'finished' | 'accessory' | 'service' | null;
  serviceStatus: ServiceStatus | null;
  id: string;
  sku: string;
  name: string;
  specification: string;
  unit: string;
  imageUrl: string | null;
  manualEntry: boolean;
  customized: boolean;
  price: number;
  amount: number;
  quantity: number;
  cancelled: number;
  shipped: number;
  pending: number;
}

export interface SalesOrder {
  version: string;
  id: string;
  number: string;
  status: Status;
  customerName: string | null;
  phone: string;
  ownerName: string;
  creator: string;
  createdAt: string;
  total: number;
  received: number;
  outstanding: number;
  refund: number;
  quantity: number;
  shipped: number;
  pending: number;
  warnings: SalesOrderWarning[];
  lines: SalesOrderLine[];
}

export type SalesOrderTab = Status | 'all';

export interface SalesOrderPage {
  status: SalesOrderTab;
  statuses: { status: Status; count: number }[];
  owners: { id: string; name: string }[];
  items: SalesOrder[];
  total: number;
}

export interface ConfirmationIssue {
  section: 'owner' | 'buyer' | 'shipping' | 'goods' | 'total';
  field: string;
  lineId?: string | null;
  name?: string | null;
}

export interface ConfirmationResult {
  version: string | null;
  warning: string | null;
  issues: ConfirmationIssue[];
  confirmed: boolean;
}

export function salesOrderConfirmation(id: string, context: string, version: string, action: 'check' | 'confirm', signal?: AbortSignal) {
  return request<ConfirmationResult>('/store/sales-orders/' + id + '/confirm' + (action === 'check' ? '/check' : ''), {
    method: 'POST', body: JSON.stringify({ context, version }), signal,
  });
}

export interface SalesOrderQuery {
  status?: SalesOrderTab;
  page: number;
  pageSize: number;
  keyword?: string;
  owner?: string;
  payment?: string;
  shipment?: string;
  warning?: string;
  start?: string;
  end?: string;
}

export function listStoreSalesOrders(query: SalesOrderQuery, signal?: AbortSignal) {
  const parameters = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') parameters.set(name, String(value));
  }
  return request<SalesOrderPage>(`/store/sales-orders?${parameters}`, { signal });
}

export interface SalesOrderDetail {
  id: string;
  recipientName: string | null;
  recipientPhone: string | null;
  deliveryRegion: string | null;
  deliveryDetail: string | null;
  note: string | null;
}

export function getStoreSalesOrderDetail(id: string, status: Status, signal: AbortSignal) {
  return request<SalesOrderDetail>(`/store/sales-orders/${encodeURIComponent(id)}/detail?status=${status}`, { signal });
}
