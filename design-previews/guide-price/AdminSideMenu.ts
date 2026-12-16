import { ref } from 'vue';
import { adminMenuEntries } from '@/services/adminPermissions';
const sideNav = ref<HTMLElement>();
const activeMenu = '/markup-configuration';
const sidebarCollapsed = false;
const expandedMenus = ['tenant-management','store-base-data-management','product-management',
  'product-common-base-data','finished-stock-base-data','slab-base-data-management'];
const visibleMenuEntries = structuredClone(adminMenuEntries.filter(item =>
  'children' in item && expandedMenus.includes(item.value)));
for (const item of visibleMenuEntries) {
  if ('children' in item) for (const group of item.children) {
    if ('children' in group) for (const link of group.children) {
      if (link.path === activeMenu) link.label = '指导价设置';
    }
  }
}
const handleMenuChange = () => {};
const handleMenuExpand = () => {};
const rememberScroll = () => {};
const handleSideNavClick = () => {};
