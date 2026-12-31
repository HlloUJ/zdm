// Script used only with the existing AdminSideMenu presentation template.
import { ref } from 'vue'
import { adminMenuEntries } from '@/services/adminPermissions'
import { inventoryPages } from './inventoryPages'

defineProps<{ activeMenu: string }>()
const sideNav = ref<HTMLElement>()
const sidebarCollapsed = false
const inventory = { label: '库存管理', value: 'inventory', icon: 'barcode', children: inventoryPages }
const groups = ['supply-chain-products', 'supply-chain-pricing']
const expandedMenus = ref([...groups, inventory.value])
const existing = adminMenuEntries.filter(item => 'children' in item
  ? groups.includes(item.value)
  : item.permissionPrefix?.startsWith('supply-chain.'))
const warehouse = existing.findIndex(item => 'path' in item && item.path === '/supply-chain/warehouse-management')
const visibleMenuEntries = [...existing.slice(0, warehouse), inventory, ...existing.slice(warehouse)]

function handleMenuChange(value: string | number) {
  const item = inventoryPages.find(entry => entry.path === value)
  if (item) window.location.hash = item.path
}
function handleMenuExpand(keys: (string | number)[]) {
  expandedMenus.value = keys.map(String)
}
function rememberScroll() {}
function handleSideNavClick() {}
