import { describe, expect, it } from 'vitest';
import type { LoginUser } from './auth';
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
const user: LoginUser = {
  id: 1, clientCode: 'supply-chain', roles: ['EMPLOYEE'], name: '测试员', phone: '', permissions: [grants[0]],
};

describe('供应链仓库管理', () => {
  it('keeps one direct page and the same ordered actions in the terminal and role matrices', () => {
    expect(adminMenuEntries.filter(entry => 'path' in entry && entry.path === path)).toEqual([
      { path, label: '仓库管理', icon: 'building', permissionPrefix: prefix },
    ]);
    expect(routePermissionPrefixMap[path]).toBe(prefix);
    const supply = filterFunctionCatalogByAudience('supply-chain');
    const role = filterFunctionCatalogByPermissions(supply, grants);
    for (const catalog of [fullFunctionCatalog, terminalFunctionTrees['supply-chain'], role]) {
      const matches = catalog.filter(module => module.value === prefix);
      expect(matches).toHaveLength(1);
      expect(matches[0].label).toBe('仓库管理');
      expect(matches[0].menus).toHaveLength(1);
      const [menu] = matches[0].menus;
      expect(menu.value).toBe(prefix + '.menu');
      expect(menu.direct).toBe(true);
      expect(menu.pages).toHaveLength(1);
      expect(menu.pages[0]).toMatchObject({ value: prefix, label: '仓库管理', tabs: [] });
      const rows = collectFunctionCatalogRows(matches[0]);
      expect(rows).toHaveLength(1);
      expect(rows[0].actions).toEqual(['查看', '新增', '编辑', '停用/启用', '删除'].map((label, index) => ({
        label, value: grants[index],
      })));
    }
    expect(normalizeTerminalPermissions('supply-chain', grants)).toEqual(grants);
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
    const platform: LoginUser = { ...user, clientCode: 'admin', roles: ['SUPER_ADMIN'], permissions: ['all'] };
    expect(hasMenuPermission(platform, prefix)).toBe(false);
    expect(hasMenuPermission({ ...platform, storeId: 2, tenantId: 1, storeType: 'cityPartner' }, prefix)).toBe(false);
  });
});
