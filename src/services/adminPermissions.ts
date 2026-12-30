import { inventoryLinks } from './supplyInventoryPages';
import { costLinks } from './purchaseCostPages';
import { canonicalBatchPermission } from './batchActionPermissions';
import { supplyTypeModule } from './supplierTypePermissions';
import { productAllViewPages, supervisedProductPages } from './productAllView';
import { canPreviewStoreOrders } from './orderPrototypePreview';
import { getUserFunctionAudience, isFunctionAllowedForAudience } from './functionAudience';
import { managementPageLabels } from './managementPageLabels';
import type { LoginUser } from './auth';

export interface AdminMenuItem {
  label: string;
  path: string;
  icon?: string;
  permissionPrefix?: string;
}

export interface AdminMenuSubgroup {
  label: string;
  value: string;
  children: AdminMenuItem[];
}

export type AdminMenuChild = AdminMenuItem | AdminMenuSubgroup;

export interface AdminMenuGroup {
  label: string;
  value: string;
  icon: string;
  children: AdminMenuChild[];
}

export type AdminMenuEntry = AdminMenuItem | AdminMenuGroup;

export const supplierListPage = {
  path: '/supplier-management',
  permissionPrefix: 'admin.supplier-management',
};
export const supplierTypePage = {
  path: '/supplier-supply-type-management',
  permissionPrefix: supplyTypeModule.prefix,
};

export const adminMenuEntries: AdminMenuEntry[] = [
  { label: '工作台', path: '/dashboard', icon: 'dashboard' },
  {
    label: '商品管理',
    value: 'store-products',
    icon: 'layers',
    children: [
      {
        label: '成品现货管理',
        path: '/store/finished-stock-management',
        permissionPrefix: 'store.finished-stock-management',
      },
      {
        label: '配件管理',
        path: '/store/accessory-management',
        permissionPrefix: 'store.accessory-management',
      },
      { label: '服务管理', path: '/store/service-management', permissionPrefix: 'store.service-management' },
      { label: '组合套装管理', path: '/store/bundle-management', permissionPrefix: 'store.bundle-management' },
    ],
  },
  {
    label: '客户管理',
    path: '/store/customer-management',
    icon: 'address-book',
    permissionPrefix: 'store.customer-management',
  },
  {
    label: '订单管理',
    value: 'store-order-management',
    icon: 'assignment',
    children: [
      { label: '销售订单', path: '/store/order-management/sales', permissionPrefix: 'store.order-management.sales' },
      {
        label: '履约任务',
        path: '/store/order-management/fulfillment',
        permissionPrefix: 'store.order-management.fulfillment',
      },
      {
        label: '款项配置',
        path: '/store/order-management/settings',
        permissionPrefix: 'store.order-management.settings',
      },
    ],
  },
  {
    label: '价格配置',
    path: '/store/price-configuration',
    icon: 'money',
    permissionPrefix: 'store.price-configuration',
  },
  {
    label: '商品管理',
    value: 'supply-chain-products',
    icon: 'layers',
    children: [
      {
        label: '成品现货管理',
        path: '/supply-chain/finished-stock-management',
        permissionPrefix: 'supply-chain.finished-stock-management',
      },
      {
        label: '配件管理',
        path: '/supply-chain/accessory-management',
        permissionPrefix: 'supply-chain.accessory-management',
      },
      { label: '大板管理', path: '/supply-chain/slab-management', permissionPrefix: 'supply-chain.slab-management' },
      {
        label: '基础数据管理',
        value: 'slab-base-data-management',
        children: [
          {
            label: '工艺管理',
            path: '/finished-stock-craft',
            permissionPrefix: 'supply-chain.product-data-center.finished-stock-craft',
          },
          { label: '品种管理', path: '/slab-variety', permissionPrefix: 'supply-chain.product-data-center.slab-variety' },
          { label: '产地管理', path: '/slab-origin', permissionPrefix: 'supply-chain.product-data-center.slab-origin' },
          { label: '纹理管理', path: '/slab-texture', permissionPrefix: 'supply-chain.product-data-center.slab-texture' },
          { label: '色系管理', path: '/slab-color', permissionPrefix: 'supply-chain.product-data-center.slab-color' },
          { label: '等级管理', path: '/slab-grade', permissionPrefix: 'supply-chain.product-data-center.slab-grade' },
        ],
      },
    ],
  },
  {
    label: '采购管理',
    value: 'purchasing',
    icon: 'cart',
    children: [{
      label: '成本价管理',
      value: 'purchase-cost',
      children: costLinks.map(({ label, path, permissionPrefix }) => ({ label, path, permissionPrefix })),
    }],
  },
  {
    label: '商品定价',
    value: 'supply-chain-pricing',
    icon: 'money',
    children: [
      { label: '成品现货定价', path: '/supply-chain/finished-stock-pricing', permissionPrefix: 'supply-chain.finished-stock-pricing' },
      { label: '配件定价', path: '/supply-chain/accessory-pricing', permissionPrefix: 'supply-chain.accessory-pricing' },
      { label: '大板定价', path: '/supply-chain/slab-pricing', permissionPrefix: 'supply-chain.slab-pricing' },
      { label: '门店级别价格系数', path: '/supply-chain/store-level-coefficient', permissionPrefix: 'supply-chain.product-pricing.store-level-coefficient' },
      { label: '指导价设置', path: '/markup-configuration', permissionPrefix: 'supply-chain.product-pricing.guide-price-setting' },
    ],
  },
  {
    label: '库存管理',
    value: 'supply-chain-inventory',
    icon: 'barcode',
    children: inventoryLinks,
  },
  {
    label: '仓库管理',
    path: '/supply-chain/warehouse-management',
    icon: 'building',
    permissionPrefix: 'supply-chain.warehouse-management',
  },
  {
    label: '租户与门店',
    value: 'tenant-management',
    icon: 'usergroup',
    children: [
      { label: '租户管理', path: '/tenant-management', permissionPrefix: 'admin.tenant.tenant-management' },
      { label: '门店管理', path: '/tenant-store-management', permissionPrefix: 'admin.tenant.tenant-store-management' },
      {
        label: '门店基础数据',
        value: 'store-base-data-management',
        children: [
          {
            label: '门店级别管理',
            path: '/store-level-management',
            permissionPrefix: 'admin.tenant.store-level-management',
          },
        ],
      },
    ],
  },
  {
    label: '商品管理',
    value: 'product-management',
    icon: 'layers',
    children: [
      {
        label: '成品现货管理',
        path: '/finished-stock-management',
        permissionPrefix: 'admin.finished-stock-management',
      },
      {
        label: '配件管理',
        path: '/accessory-management',
        permissionPrefix: 'admin.accessory-management',
      },
      { label: '大板管理', path: '/slab-management', permissionPrefix: 'admin.slab-management' },
      {
        label: '商品公共基础数据',
        value: 'product-common-base-data',
        children: [
          { label: '商品分类管理', path: '/product-category', permissionPrefix: 'admin.product-data-center.category' },
          { label: '属性库管理', path: '/product-attribute', permissionPrefix: 'admin.product-data-center.attribute' },
          {
            label: '属性值管理',
            path: '/product-attribute-value',
            permissionPrefix: 'admin.product-data-center.attribute-value',
          },
          {
            label: '分类属性模板',
            path: '/category-attribute-template',
            permissionPrefix: 'admin.product-data-center.category-attribute-template',
          },
        ],
      },
    ],
  },
  {
    label: '供应商管理',
    icon: 'usergroup',
    ...supplierListPage,
  },
  {
    label: '门店分类管理',
    path: '/store-category-management',
    icon: 'folder',
    permissionPrefix: 'admin.tenant.store-category-management',
  },
  {
    label: '权限管理',
    value: 'permission-management',
    icon: 'secured',
    children: [
      {
        label: '员工管理',
        path: '/employee-management',
        permissionPrefix: 'admin.permission-management.employee-management',
      },
      {
        label: '角色管理',
        path: '/role-management',
        permissionPrefix: 'admin.permission-management.role-management',
      },
      {
        label: '终端功能分配',
        path: '/terminal-function-allocation',
        permissionPrefix: 'admin.permission-management.terminal-function-allocation',
      },
    ],
  },
].map((entry: AdminMenuEntry) => {
  if (!('path' in entry) || !entry.permissionPrefix) return entry;
  const label = managementPageLabels[entry.permissionPrefix];
  return label ? { ...entry, label } : entry;
});

// The subpage still has its own route guard even though it no longer has a sidebar item.
export const routePermissionPrefixMap = Object.fromEntries(
  [...adminMenuEntries, supplierTypePage].flatMap((entry) => {
    if ('children' in entry) {
      return entry.children.flatMap((item) =>
        'path' in item
          ? [[item.path, item.permissionPrefix]]
          : item.children.map((child) => [child.path, child.permissionPrefix]),
      );
    }
    return [[entry.path, entry.permissionPrefix]];
  }),
);

export function isSuperAdmin(user: LoginUser) {
  return user.roles.includes('SUPER_ADMIN');
}

export function hasPermission(user: LoginUser, permission: string) {
  permission = canonicalBatchPermission(permission);
  if (canPreviewStoreOrders(user, permission)) return true;
  if (!isFunctionAllowedForAudience(permission, getUserFunctionAudience(user))) return false;
  return (
    isSuperAdmin(user) ||
    user.permissions.includes('all') ||
    getPermissionCandidates(permission).some((candidate) =>
      user.permissions.some((grant) => canonicalBatchPermission(grant) === candidate),
    )
  );
}

export function hasAnyPermission(user: LoginUser, permissions: string[]) {
  return permissions.some((permission) => hasPermission(user, permission));
}

export function hasPermissionPrefix(user: LoginUser, prefix?: string) {
  if (canPreviewStoreOrders(user, prefix)) return true;
  if (!prefix) return true;
  if (!isFunctionAllowedForAudience(prefix, getUserFunctionAudience(user))) return false;
  if (isSuperAdmin(user) || user.permissions.includes('all')) return true;
  return user.permissions.some((permission) => permission === prefix || permission.startsWith(`${prefix}.`));
}

export function isPlatformSuperAdmin(user: LoginUser) {
  return (
    (user.clientCode == null || user.clientCode === 'admin') &&
    user.tenantId == null &&
    user.storeId == null &&
    isSuperAdmin(user)
  );
}

export function hasMenuPermission(user: LoginUser, prefix?: string) {
  if (prefix === supplierTypePage.permissionPrefix) return hasPermission(user, supplyTypeModule.permission);
  if (canPreviewStoreOrders(user, prefix)) return true;
  if (prefix === 'admin.permission-management.terminal-function-allocation') return isPlatformSuperAdmin(user);
  if (!prefix) return isSuperAdmin(user) || user.permissions.includes('all');
  if (!isFunctionAllowedForAudience(prefix, getUserFunctionAudience(user))) return false;
  if (isSuperAdmin(user) || user.permissions.includes('all')) return true;
  if (/^supply-chain\.(finished-stock|accessory|slab)-pricing$/.test(prefix)) {
    return hasAnyPermission(user, ['all', 'pending', 'priced'].map(tab => prefix + '.' + tab + '.view'));
  }
  if (inventoryLinks.some(link => link.permissionPrefix === prefix)) return hasPermission(user, prefix + '.view');
  if (costLinks.some(link => link.permissionPrefix === prefix)) return hasPermission(user, prefix + '.view');
  if (supervisedProductPages.has(prefix))
    return hasAnyPermission(user, [`${prefix}.view`, `${prefix}.operation-log.view`]);
  if (prefix === 'store.bundle-management') return hasPermission(user, 'store.bundle-management.manage');
  if (prefix === 'admin.tenant.store-category-management') {
    return ['finished', 'accessory'].some((scope) => user.permissions.includes(`${prefix}.${scope}.view`));
  }
  if (prefix === 'store.price-configuration') {
    return ['price', 'discount'].some((kind) =>
      ['finished', 'accessory'].some((scope) => user.permissions.includes(`${prefix}.${kind}.${scope}.view`)),
    );
  }
  return user.permissions.some(
    (permission) =>
      permission === `${prefix}.view` ||
      (permission.startsWith(`${prefix}.`) &&
        permission.endsWith('.view') &&
        !(productAllViewPages.has(prefix) && permission === `${prefix}.all.view`)),
  );
}

export function menuEntriesForUser(user: LoginUser) {
  if (hasMenuPermission(user, supplierListPage.permissionPrefix) ||
      !hasMenuPermission(user, supplierTypePage.permissionPrefix)) return adminMenuEntries;

  return adminMenuEntries.map((entry) =>
    'path' in entry && entry.path === supplierListPage.path ? { ...entry, ...supplierTypePage } : entry,
  );
}

export function getFirstAccessiblePath(user: LoginUser) {
  for (const entry of menuEntriesForUser(user)) {
    if ('children' in entry) {
      const firstChild = entry.children
        .flatMap((item) => ('path' in item ? [item] : item.children))
        .find((item) => hasMenuPermission(user, item.permissionPrefix));
      if (firstChild) return firstChild.path;
    } else if (hasMenuPermission(user, entry.permissionPrefix)) {
      return entry.path;
    }
  }
  return '';
}

const permissionAliases: Record<string, string[]> = {
  ...Object.fromEntries([...supervisedProductPages].map((page) => [page + '.view', [page + '.selling.view']])),
  'admin.tenant.store-category-management.toggle-status': [
    'admin.tenant.store-category-management.disable',
    'admin.tenant.store-category-management.enable',
  ],
  ...Object.fromEntries(
    (['finished', 'accessory'] as const).map((scope) => [
      `admin.product-data-center.category.${scope}.toggle-status`,
      [`admin.product-data-center.category.${scope}.disable`, `admin.product-data-center.category.${scope}.enable`],
    ]),
  ),
  'admin.permission-management.employee-management.create': [
    'admin.permission-management.employee-management.邀请员工',
  ],
  'admin.permission-management.employee-management.edit': ['admin.permission-management.employee-management.编辑员工'],
  'admin.permission-management.employee-management.toggle-status': [
    'admin.permission-management.employee-management.停用/启用',
  ],
  'admin.permission-management.employee-management.delete': ['admin.permission-management.employee-management.删除'],
};

function getPermissionCandidates(permission: string) {
  return [permission, ...(permissionAliases[permission] ?? [])];
}
