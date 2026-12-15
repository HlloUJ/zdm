import { SwapIcon } from 'tdesign-icons-vue-next';
import { computed, ref } from 'vue';
import IdentityContextIcon from '@/components/IdentityContextIcon.vue';
import AdminBrand from '@/components/AdminBrand.vue';
import PopupHeading from './PopupHeading.vue';

const props = defineProps<{ version: number }>();
const widths = [292, 364, 328, 316, 340];
const useSemanticIcons = [2, 4].includes(props.version);
const identityOptions = [
  { value: 1, name: '运营管理平台', type: '运营端', icon: useSemanticIcons ? 'chart-line-board' : 'city-8' },
  { value: 2, name: '供应链协同系统', type: '供应链端', icon: useSemanticIcons ? 'undertake-delivery' : 'city-8' },
  { value: 3, name: '赵云的01号门店', type: '门店端 · 合伙人门店', icon: 'storefront', sectionStart: true },
].map(item => ({ ...item, label: item.name + ' · ' + item.type }));
const switchableIdentityContexts = identityOptions.map(item => ({ identityId: item.value }));
const selectedIdentityId = ref(1);
const selected = computed(() => identityOptions.find(item => item.value === selectedIdentityId.value)!);
const loginUser = computed(() => ({ name: '赵云', identityId: selected.value.value }));
const avatarText = '赵', roleText = '管理员';
const currentIdentityLabel = computed(() => selected.value.name);
const currentIdentityType = computed(() => selected.value.type);
const identitySelectorOpen = ref(true), identityPointerFocus = ref(false);
const switchingIdentity = false, identityIndicator = false, logoutIndicator = false, loggingOut = false;
const identityIcon = () => selected.value.icon;
const buttonTheme = () => 'default';
const handleIdentityChange = () => {};
const handleLogout = () => {};
