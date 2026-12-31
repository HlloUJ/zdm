import { ref } from 'vue'
import AdminBrand from '@/components/AdminBrand.vue'
import IdentityContextIcon from '@/components/IdentityContextIcon.vue'
import { SwapIcon } from 'tdesign-icons-vue-next'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'

const loginUser = {name:'林晓', identityId:1}
const selectedIdentityId = ref(1), identityPointerFocus=ref(false), identitySelectorOpen=ref(false)
const identityContexts=[], identityOptions=[], currentIdentityLabel='供应链协同系统', currentIdentityType='供应链端'
const roleText='管理员', identityIcon=()=> 'undertake-delivery'
const canSwitchIdentity=true, switchingIdentity=false, identityIndicator=false, logoutIndicator=false, loggingOut=false
function handleIdentityChange() {}
function handleLogout() {}
