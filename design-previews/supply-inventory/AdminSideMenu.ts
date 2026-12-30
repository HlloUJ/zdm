import { ref } from 'vue'
import { adminMenuEntries } from '@/services/adminPermissions'
const sideNav = ref<HTMLElement>(), activeMenu = '', sidebarCollapsed = false
const expandedMenus = ['supply-chain-products','supply-chain-pricing']
const visibleMenuEntries = adminMenuEntries.filter(item => 'children' in item
  ? expandedMenus.includes(item.value)
  : item.permissionPrefix?.startsWith('supply-chain.'))
function handleMenuChange() {}
function handleMenuExpand() {}
function rememberScroll() {}
function handleSideNavClick() {}
