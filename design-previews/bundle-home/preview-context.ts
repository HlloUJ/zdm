import { ref } from 'vue';
import { adminMenuEntries as sourceMenu, type AdminMenuEntry } from '../../src/services/adminPermissions';
import type { LoginUser } from '../../src/services/auth';
import variants from './variants.json';

export { hasMenuPermission } from '../../src/services/adminPermissions';
export const homePath = '/store/bundle-management';
const requested = new URLSearchParams(location.search).get('v');
export const variant = variants.find(item => item.id === requested)?.id || '01';
export const adminMenuEntries: AdminMenuEntry[] = sourceMenu.map(entry =>
  'children' in entry && entry.value === 'store-products'
    ? { ...entry, children: [...entry.children, { label: variant === '01' ? '组合套装管理' : '组合套装', path: homePath }] }
    : entry,
);
const session: LoginUser = {
  id: 1, identityId: 1, tenantId: 1, storeId: 1, storeType: 'cityPartner',
  clientCode: 'admin', identityType: 'store_admin', storeName: '杭州城西店',
  name: '林悦', phone: '', roles: ['STORE_ADMIN'], roleNames: ['门店管理员'], permissions: ['all'],
};
export const getLoginUser = () => session;
export const listIdentityContexts = async () => [];
// The surrounding application chrome is inert in the design preview.
export const logout = async () => {};
export const switchIdentity = async () => {};
export const useSideMenuState = () => {
  const expandedMenus = ref(['store-products']);
  return {
    scrollPosition: { top: 0, menuTop: 0 },
    expandedMenus,
    handleMenuExpand: (values: (string | number)[]) => { expandedMenus.value = values.map(String); },
  };
};
