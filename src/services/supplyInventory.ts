import { request } from './http';
import type { InventoryKind } from './supplyInventoryPages';

export type Place = '装点猫仓库' | '装点猫门店' | '供应商';
export interface InventorySite {
  ref: string; place: Place; custodian: string; name: string; address: string; contact: string; phone: string;
}
export interface DirectoryData {
  sites: InventorySite[];
  parties: { key: string; name: string; type: string }[];
}
export interface InventoryProduct {
  id: number; productId: number; name: string; label: string; photo: number | null; revision: number;
}
interface Balance {
  id: number; skuId: number; site: InventorySite; providerKey: string;
  provider: string; quantity: number; locked: number;
}
export interface Allocation {
  balanceId: number; number: string; store: string; responsible: string; phone: string; quantity: number;
}
export interface Snapshot {
  products: { records: InventoryProduct[]; total: number; page: number };
  photos: Record<number, string>;
  balances: Balance[];
  holds: Allocation[];
  directory: DirectoryData | null;
}
export type Action = '入库' | '出库' | '盘点' | '调拨' | '购买变更';
export interface InventoryLine {
  quantity: number; note: string; siteRef?: string; custodian?: string;
  address?: string; balanceId?: number; purchased?: boolean; providerKey?: string;
}
export interface Movement {
  id: number; action: Action; warehouse: string; before: number; after: number; provider: string;
  purchaseQuantity: number | null; purchasedBefore: boolean | null; receiptPurchasedQuantity: number | null;
  target: string | null; targetBefore: number; targetAfter: number; note: string; operator: string; time: number;
}
const endpoint = (kind: InventoryKind) => '/admin/supply-inventory/' + kind;
export const listInventory = (kind: InventoryKind, keyword: string, page: number, pageSize: number, signal: AbortSignal) =>
  request<Snapshot>(endpoint(kind) + '?' + new URLSearchParams({ keyword, page: String(page), pageSize: String(pageSize) }), { signal });
export const inventoryDetail = (kind: InventoryKind, sku: string, receipt: boolean, signal: AbortSignal) =>
  request<Snapshot>(endpoint(kind) + '/' + sku + '?receipt=' + receipt, { signal });
export const inventoryHistory = (kind: InventoryKind, sku: string, query: URLSearchParams, signal: AbortSignal) =>
  request<{records: Movement[]; total: number; page: number}>(endpoint(kind) + '/' + sku + '/history?' + query, { signal });
export const changeInventory = (kind: InventoryKind, sku: string, revision: number, action: Action, lines: InventoryLine[]) =>
  request<{ total: number; available: number }>(endpoint(kind) + '/' + sku, {
    method: 'POST', body: JSON.stringify({ revision, action, lines }),
  });
