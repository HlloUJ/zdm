import { computed, ref, onMounted, onBeforeUnmount } from 'vue';
import { adminMenuEntries } from '@/services/adminPermissions';
import { kinds, type Kind } from './sample';

const props = defineProps<{ kind: Kind }>();
const emit = defineEmits<{ select: [kind: Kind] }>();
const sideNav = ref<HTMLElement>();
const activeMenu = computed(() => 'cost-' + props.kind);
const sidebarCollapsed = ref(false);
const expand = ['purchasing', 'purchase-cost'];
const expandedMenus = ref(expand);
const currentMenus = adminMenuEntries.filter(entry => 'children' in entry
  ? ['supply-chain-products', 'supply-chain-pricing'].includes(entry.value)
  : entry.permissionPrefix?.startsWith('supply-chain.'));
const visibleMenuEntries = [
  currentMenus[0],
  {
    label: '采购管理', value: 'purchasing', icon: 'cart',
    children: [{ label: '成本价管理', value: 'purchase-cost',
      children: Object.entries(kinds).map(([k, label]) => ({ path: 'cost-' + k, label: label + '成本价管理' })) }],
  },
  ...currentMenus.slice(1),
];
function handleMenuChange(path: string) {
  if (path.startsWith('cost-')) emit('select', path.slice(5) as Kind);
}
const handleMenuExpand = (values: string[]) => { expandedMenus.value = values; };
const resize = () => { sidebarCollapsed.value = innerWidth <= 991; };
onMounted(() => { resize(); window.addEventListener('resize', resize); });
onBeforeUnmount(() => window.removeEventListener('resize', resize));
const rememberScroll = () => {};
const handleSideNavClick = () => {};
