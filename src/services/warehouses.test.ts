import { describe, expect, it } from 'vitest';
import type { LoginUser } from './auth';
import { warehouseLabel, type Warehouse } from './warehouses';
import {
  adminMenuEntries, getFirstAccessiblePath, hasMenuPermission, hasPermission, routePermissionPrefixMap,
} from './adminPermissions';
import {
  collectFunctionCatalogRows, filterFunctionCatalogByAudience, filterFunctionCatalogByPermissions,
  fullFunctionCatalog, getFunctionCatalogPermissionValues, normalizeTerminalPermissions, terminalFunctionTrees,
} from './functionCatalog';

const prefix = 'supply-chain.warehouse-management';
const path = '/supply-chain/warehouse-management';
const grants = ['view', 'create', 'edit', 'toggle-status', 'delete'].map(action => prefix + '.' + action);
const partnerGrants = grants.map(action => action.replace(prefix, prefix + '.partner-store'));
const supplierGrants = grants.map(action => action.replace(prefix, prefix + '.supplier'));
const internalGrants = grants.map(action => action.replace(prefix, prefix + '.internal-supplier'));
const user: LoginUser = {
  id: 1, clientCode: 'supply-chain', roles: ['EMPLOYEE'], name: '测试员', phone: '', permissions: [grants[0]],
};

describe('供应链库存地址管理', () => {
  it('keeps one direct page and the same ordered actions in the terminal and role matrices', () => {
    expect(adminMenuEntries.filter(entry => 'path' in entry && entry.path === path)).toEqual([
      { path, label: '库存地址管理', icon: 'building', permissionPrefix: prefix },
    ]);
    expect(routePermissionPrefixMap[path]).toBe(prefix);
    const supply = filterFunctionCatalogByAudience('supply-chain');
    const role = filterFunctionCatalogByPermissions(supply, [...grants, ...partnerGrants, ...supplierGrants, ...internalGrants]);
    for (const catalog of [fullFunctionCatalog, terminalFunctionTrees['supply-chain'], role]) {
      const matches = catalog.filter(module => module.value === prefix);
      expect(matches).toHaveLength(1);
      expect(matches[0].label).toBe('库存地址管理');
      expect(matches[0].menus).toHaveLength(1);
      const [menu] = matches[0].menus;
      expect(menu.value).toBe(prefix + '.menu');
      expect(menu.direct).toBe(true);
      expect(menu.pages).toHaveLength(1);
      expect(menu.pages[0]).toMatchObject({ value: prefix, label: '库存地址管理', actions: [] });
      const rows = collectFunctionCatalogRows(matches[0]);
      expect(rows.map(row => row.tabLabels)).toEqual([['平台仓库'], ['合伙人门店仓库'], ['内部供应商仓库'], ['外部供应商仓库']]);
      for (const [tab, permissions] of [grants, partnerGrants, internalGrants, supplierGrants].entries()) {
        expect(rows[tab].actions).toEqual(['查看', '新增', '编辑', '停用/启用', '删除'].map((label, index) => ({
          label, value: permissions[index],
        })));
      }
    }
    expect(normalizeTerminalPermissions('supply-chain', grants)).toEqual(grants);
    expect(normalizeTerminalPermissions('supply-chain', [partnerGrants[2]])).toEqual([partnerGrants[0], partnerGrants[2]]);
    expect(normalizeTerminalPermissions('supply-chain', [internalGrants[2]])).toEqual([internalGrants[0], internalGrants[2]]);
    expect(normalizeTerminalPermissions('supply-chain', [supplierGrants[2]]))
      .toEqual([supplierGrants[0], supplierGrants[2]]);
    for (const other of ['admin', 'store', 'supplier'] as const) {
      const permissions = getFunctionCatalogPermissionValues(filterFunctionCatalogByAudience(other));
      expect(permissions.filter(value => value.startsWith(prefix))).toEqual([]);
    }
    const restricted = filterFunctionCatalogByPermissions(supply, [grants[0], grants[2]]);
    expect(getFunctionCatalogPermissionValues(restricted)).toEqual([grants[0], grants[2]]);
  });

  it('hides the menu without view and keeps action grants separate', () => {
    expect(getFirstAccessiblePath(user)).toBe(path);
    expect(hasMenuPermission(user, prefix)).toBe(true);
    expect(hasMenuPermission({ ...user, permissions: [] }, prefix)).toBe(false);
    for (const permission of grants.slice(1)) {
      expect(hasPermission(user, permission)).toBe(false);
      expect(hasPermission({ ...user, permissions: [grants[0], permission] }, permission)).toBe(true);
    }
    const supplierOnly = { ...user, permissions: supplierGrants };
    expect(getFirstAccessiblePath(supplierOnly)).toBe(path);
    expect(hasMenuPermission(supplierOnly, prefix)).toBe(true);
    for (const grant of grants) expect(hasPermission(supplierOnly, grant)).toBe(false);
    for (const grant of supplierGrants) expect(hasPermission({ ...user, permissions: grants }, grant)).toBe(false);
    expect(hasMenuPermission({ ...user, permissions: [supplierGrants[1]] }, prefix)).toBe(false);
    const platform: LoginUser = { ...user, clientCode: 'admin', roles: ['SUPER_ADMIN'], permissions: ['all'] };
    expect(hasMenuPermission(platform, prefix)).toBe(false);
    expect(hasMenuPermission({ ...platform, storeId: 2, tenantId: 1, storeType: 'cityPartner' }, prefix)).toBe(false);
  });

  it('isolates partner warehouse grants and identifies unnamed warehouses by tenant, store and address', () => {
    const partnerOnly = { ...user, permissions: partnerGrants };
    const others = { ...user, permissions: [...grants, ...supplierGrants, ...internalGrants] };
    expect(getFirstAccessiblePath(partnerOnly)).toBe(path);
    expect(hasMenuPermission({ ...user, permissions: [partnerGrants[1]] }, prefix)).toBe(false);
    for (const grant of others.permissions) expect(hasPermission(partnerOnly, grant)).toBe(false);
    for (const grant of partnerGrants) expect(hasPermission(others, grant)).toBe(false);
    const row = { tenantId: 2, tenantName: '甲租户', storeId: 8, storeName: '甲门店', address: '工业路1号', name: '', code: '' } as Warehouse;
    expect(warehouseLabel(row)).toBe('甲租户 · 甲门店 · 工业路1号');
    expect(warehouseLabel({ ...row, name: '南仓', code: 'GZ' })).toBe('甲租户 · 甲门店 · 南仓（GZ） · 工业路1号');
  });

  it('isolates internal supplier actions and shows the store even for unnamed warehouses', () => {
    const internal = { ...user, permissions: internalGrants };
    const others = { ...user, permissions: [...grants, ...partnerGrants, ...supplierGrants] };
    expect(getFirstAccessiblePath(internal)).toBe(path);
    expect(hasMenuPermission({ ...user, permissions: [internalGrants[1]] }, prefix)).toBe(false);
    for (const grant of others.permissions) expect(hasPermission(internal, grant)).toBe(false);
    for (const grant of internalGrants) expect(hasPermission(others, grant)).toBe(false);
    const row = { storeId: 81, tenantName: '甲租户', storeName: '甲工厂', name: '', code: '', address: '东区' } as Warehouse;
    expect(warehouseLabel(row)).toBe('甲租户 · 甲工厂 · 东区');
  });

  it('identifies an unnamed warehouse by supplier and address in confirmations', () => {
    const row = { supplierId: 42, supplierName: '甲供应商', address: '工业路1号', name: '', code: '' } as Warehouse;
    expect(warehouseLabel(row)).toBe('甲供应商 · 工业路1号');
    expect(warehouseLabel({ ...row, code: 'GZ' })).toBe('甲供应商 · GZ · 工业路1号');
    expect(warehouseLabel({ ...row, name: '南仓' })).toBe('甲供应商 · 南仓 · 工业路1号');
    expect(warehouseLabel({ ...row, name: '南仓', code: 'GZ', supplierId: undefined })).toBe('南仓（GZ）');
  });
});
