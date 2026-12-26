import { ref } from 'vue';
import { adminMenuEntries } from '@/services/adminPermissions';

const sideNav = ref<HTMLElement>();
const activeMenu = '/supply-chain/' + ({ finished: 'finished-stock', slab: 'slab', accessory: 'accessory' }[new URLSearchParams(location.search).get('kind') ?? 'finished'] ?? 'finished-stock') + '-pricing';
const sidebarCollapsed = false;
const expandedMenus = ['supply-chain-products', 'supply-chain-pricing'];
const visibleMenuEntries = adminMenuEntries.filter(entry => 'children' in entry
  ? expandedMenus.includes(entry.value)
  : entry.permissionPrefix?.startsWith('supply-chain.'));
const handleMenuChange = () => {};
const handleMenuExpand = () => {};
const rememberScroll = () => {};
const handleSideNavClick = () => {};
