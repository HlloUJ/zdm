import { getChinaRegionLabel } from '@/utils/chinaRegions';
import { request } from './http';

export interface WarehouseProfile {
  name: string;
  code: string;
  regionCode: string;
  detailAddress: string;
  manager: string;
  contactPhone: string;
  remark: string;
}

export interface Warehouse extends Omit<WarehouseProfile, 'regionCode'> {
  regionCode?: string | null;
  region?: string | null;
  address: string;
  id: number;
  status: 'enabled' | 'disabled';
  createdByName?: string;
  createdAt: string;
}

const path = '/admin/warehouses';

export function listWarehouses() {
  return request<Warehouse[]>(path);
}

function profileBody(profile: WarehouseProfile) {
  return JSON.stringify({ ...profile, region: getChinaRegionLabel(profile.regionCode) });
}

export function checkWarehouseProfile(profile: WarehouseProfile, id?: number) {
  return request<boolean>(path + '/profile-check' + (id == null ? '' : '?id=' + id), {
    method: 'POST',
    body: profileBody(profile),
  });
}

export function saveWarehouse(profile: WarehouseProfile, id?: number) {
  return request<Warehouse>(id ? path + '/' + id : path, {
    method: id ? 'PUT' : 'POST',
    body: profileBody(profile),
  });
}

export function checkWarehouseStatus(id: number) {
  return request<Warehouse>(path + '/' + id + '/status-check');
}

export function checkWarehouseDelete(id: number) {
  return request<Warehouse>(path + '/' + id + '/delete-check');
}

export function deleteWarehouse(id: number) {
  return request<boolean>(path + '/' + id, { method: 'DELETE' });
}

export function changeWarehouseStatus(id: number, status: Warehouse['status']) {
  return request<Warehouse>(path + '/' + id + '/status', {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}
