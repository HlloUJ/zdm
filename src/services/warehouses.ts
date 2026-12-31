import { getChinaRegionLabel } from '@/utils/chinaRegions';
import { request } from './http';

export type WarehouseKind = 'platform' | 'partner-store' | 'supplier' | 'internal-supplier';

export interface WarehouseSupplier {
  id: number;
  name: string;
}

export interface WarehouseTenant {
  id: number;
  name: string;
  stores: { id: number; name: string }[];
}

export interface WarehouseProfile {
  supplierId?: number;
  tenantId?: number;
  storeId?: number;
  name: string;
  code: string;
  regionCode: string;
  detailAddress: string;
  manager: string;
  contactPhone: string;
  remark: string;
}

export interface Warehouse extends Omit<WarehouseProfile, 'regionCode'> {
  supplierName?: string;
  tenantName?: string;
  storeName?: string;
  regionCode?: string | null;
  region?: string | null;
  address: string;
  id: number;
  status: 'enabled' | 'disabled';
  createdByName?: string;
  createdAt: string;
}

const paths = {
  platform: '/admin/warehouses',
  'partner-store': '/admin/partner-store-warehouses',
  supplier: '/admin/supplier-warehouses',
  'internal-supplier': '/admin/internal-supplier-warehouses',
};

export function warehouseTenantOptions(kind: 'partner-store' | 'internal-supplier') {
  return request<WarehouseTenant[]>(paths[kind] + '/tenant-options');
}

export function warehouseSupplierOptions() {
  return request<WarehouseSupplier[]>(paths.supplier + '/supplier-options');
}

export function listWarehouses(kind: WarehouseKind) {
  return request<Warehouse[]>(paths[kind]);
}

function profileBody(profile: WarehouseProfile) {
  return JSON.stringify({ ...profile, region: getChinaRegionLabel(profile.regionCode) });
}

export function checkWarehouseProfile(kind: WarehouseKind, profile: WarehouseProfile, id?: number) {
  return request<boolean>(paths[kind] + '/profile-check' + (id == null ? '' : '?id=' + id), {
    method: 'POST',
    body: profileBody(profile),
  });
}

export function saveWarehouse(kind: WarehouseKind, profile: WarehouseProfile, id?: number) {
  return request<Warehouse>(id ? paths[kind] + '/' + id : paths[kind], {
    method: id ? 'PUT' : 'POST',
    body: profileBody(profile),
  });
}

export function checkWarehouseStatus(kind: WarehouseKind, id: number) {
  return request<Warehouse>(paths[kind] + '/' + id + '/status-check');
}

export function checkWarehouseDelete(kind: WarehouseKind, id: number) {
  return request<Warehouse>(paths[kind] + '/' + id + '/delete-check');
}

export function deleteWarehouse(kind: WarehouseKind, id: number) {
  return request<boolean>(paths[kind] + '/' + id, { method: 'DELETE' });
}

export function changeWarehouseStatus(kind: WarehouseKind, id: number, status: Warehouse['status']) {
  return request<Warehouse>(paths[kind] + '/' + id + '/status', {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export function warehouseLabel(row: Warehouse) {
  if (!row.supplierId && !row.storeId) return row.name + '（' + row.code + '）';
  const identifier = row.name && row.code ? row.name + '（' + row.code + '）' : row.name || row.code;
  return [row.tenantName, row.storeName, row.supplierName, identifier, row.address].filter(Boolean).join(' · ');
}
