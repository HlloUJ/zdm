import { ref } from 'vue';
import AdminBrand from '@/components/AdminBrand.vue';
import IdentityContextIcon from '@/components/IdentityContextIcon.vue';
import { SwapIcon } from 'tdesign-icons-vue-next';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';

const loginUser = { name: '赵云', identityId: 1 };
const currentIdentityLabel = '供应链协同系统', currentIdentityType = '供应链端', roleText = '管理员';
const identitySelectorOpen = ref(false), identityPointerFocus = ref(false), selectedIdentityId = ref(1);
const identityOptions = [], identityContexts = [], canSwitchIdentity = true;
const switchingIdentity = false, identityIndicator = false, logoutIndicator = false, loggingOut = false;
const identityIcon = () => 'undertake-delivery';
const handleIdentityChange = () => {};
const handleLogout = () => {};
