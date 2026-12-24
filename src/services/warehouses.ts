import { request } from './http';

export interface WarehouseProfile {
  name: string;
  code: string;
  address: string;
  manager: string;
  contactPhone: string;
  remark: string;
}

export interface Warehouse extends WarehouseProfile {
  id: number;
  status: 'enabled' | 'disabled';
  createdByName?: string;
  createdAt: string;
}

const path = '/admin/warehouses';

export function listWarehouses() {
  return request<Warehouse[]>(path);
}

export function saveWarehouse(profile: WarehouseProfile, id?: number) {
  return request<Warehouse>(id ? path + '/' + id : path, {
    method: id ? 'PUT' : 'POST',
    body: JSON.stringify(profile),
  });
}

export function checkWarehouseStatus(id: number) {
  return request<Warehouse>(path + '/' + id + '/status-check');
}

export function changeWarehouseStatus(id: number, status: Warehouse['status']) {
  return request<Warehouse>(path + '/' + id + '/status', {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}
