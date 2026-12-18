<template>
  <header class="top-nav">
    <div class="brand identity-brand">
      <AdminBrand />
    </div>
    <div
      class="identity-context"
      :aria-busy="!identityContexts"
      :role="canSwitchIdentity ? undefined : 'group'"
      :aria-label="canSwitchIdentity ? undefined : `${currentIdentityLabel} · ${currentIdentityType}`"
    >
      <t-select
        v-model="selectedIdentityId"
        v-model:popup-visible="identitySelectorOpen"
        class="identity-control"
        :inert="!canSwitchIdentity"
        :readonly="!canSwitchIdentity || switchingIdentity"
        :aria-busy="switchingIdentity"
        :class="{
          'brand-context-select': canSwitchIdentity,
          'identity-static': !canSwitchIdentity,
          'identity-pointer-focus': identityPointerFocus,
        }"
        :input-props="{ inputClass: 'identity-context-input', borderless: true, value: '', placeholder: '' }"
        :popup-props="{
          overlayInnerClassName: 'zdm-identity-popup',
          placement: 'bottom-left',
          popperOptions: { modifiers: [{ name: 'offset', options: { offset: [48, 4] } }] },
          overlayInnerStyle: { minWidth: '316px', maxWidth: 'calc(100vw - 32px)' },
        }"
        :aria-label="canSwitchIdentity ? '切换业务身份' : undefined"
        @pointerdown.capture="identityPointerFocus = true"
        @keydown.capture="identityPointerFocus = false"
        @keyup.capture="identityPointerFocus = false"
        @change="handleIdentityChange"
      >
        <template #prefixIcon>
          <span class="identity-icon identity-trigger-icon"
            ><IdentityContextIcon :name="identityIcon(loginUser)"
          /></span>
        </template>
        <template #panelTopContent>
          <div class="identity-panel-heading"><SwapIcon aria-hidden="true" />切换身份</div>
        </template>
        <template #suffixIcon><span /></template>
        <!-- The current identity is available before Select has any matching options. -->
        <template #label>
          <span class="brand-context-label identity-lines">
            <span class="identity-title-row">
              <span class="identity-name" :title="currentIdentityLabel">{{ currentIdentityLabel }}</span>
              <t-loading v-if="identityIndicator" size="small" />
              <t-icon
                v-else
                name="chevron-down"
                class="identity-toggle"
                :class="{ 'identity-toggle-open': identitySelectorOpen }"
                aria-hidden="true"
              />
            </span>
            <span class="identity-type">{{ currentIdentityType }}</span>
          </span>
        </template>
        <t-option
          v-for="option in identityOptions"
          :key="option.value"
          class="identity-context-option"
          :label="option.label"
          :value="option.value"
        >
          <span class="identity-option-layout" :class="{ 'identity-section-start': option.sectionStart }">
            <span class="identity-icon identity-option-icon"><IdentityContextIcon :name="option.icon" /></span>
            <span class="identity-lines">
              <span class="identity-name" :title="option.name">{{ option.name }}</span>
              <span class="identity-type">{{ option.type }}</span>
            </span>
            <t-icon
              v-if="option.value === loginUser.identityId"
              name="check"
              class="identity-current-check"
              aria-label="当前身份"
            />
          </span>
        </t-option>
      </t-select>
    </div>

    <div class="top-actions">
      <t-button data-button-control="notification-indicator" shape="square" variant="text" aria-label="消息通知">
        <t-icon name="notification" />
      </t-button>
      <div class="user-meta">
        <span class="user-name" :title="loginUser.name">{{ loginUser.name }}</span>
        <span class="user-role" :title="roleText">{{ roleText }}</span>
        <svg class="account-paw" viewBox="0 0 46 42" fill="currentColor" aria-hidden="true">
          <ellipse cx="7" cy="18" rx="4" ry="6" transform="rotate(-28 7 18)"/>
          <ellipse cx="16" cy="9" rx="4.5" ry="6.5" transform="rotate(-14 16 9)"/>
          <ellipse cx="29" cy="9" rx="4.5" ry="6.5" transform="rotate(14 29 9)"/>
          <ellipse cx="39" cy="18" rx="4" ry="6" transform="rotate(28 39 18)"/>
          <path d="M9 33Q9 28 16 22C20 17 26 17 30 22Q37 28 37 33Q36 40 29 38Q23 36 17 38Q10 40 9 33"/>
        </svg>
      </div>
      <t-button data-loading-button="icon" variant="text" :theme="buttonTheme('logout')" :disabled="loggingOut" :loading="logoutIndicator" @click="handleLogout">
        <template #icon><t-icon name="logout" /></template>
        退出登录
      </t-button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { useDelayedLoading } from '@/composables/useDelayedLoading';
import AdminBrand from '@/components/AdminBrand.vue';
import IdentityContextIcon from '@/components/IdentityContextIcon.vue';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { adminFeedback } from '@/components/foundation';
import { SwapIcon } from 'tdesign-icons-vue-next';
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { getLoginUser, listIdentityContexts, logout, switchIdentity, type IdentityContext } from '@/services/auth';

const router = useRouter();
const loginUser = computed(() => getLoginUser());
const identityContexts = ref<IdentityContext[]>();
const selectedIdentityId = ref(loginUser.value.identityId);
const switchingIdentity = ref(false);
const identityPointerFocus = ref(false);
const identitySelectorOpen = ref(false);
const storeTypeLabels: Record<NonNullable<IdentityContext['storeType']>, string> = {
  cityPartner: '合伙人门店',
  slabSupplier: '大板供应商',
  finishedSupplier: '成品供应商',
  factory: '工厂',
};
const identityTypeLabel = (
  context: Pick<IdentityContext, 'clientCode' | 'tenantId' | 'storeId' | 'storeType' | 'storeName'>,
) => {
  if (context.clientCode === 'supply-chain') return '供应链端';
  if (context.storeName || context.storeId) {
    return context.storeType ? `门店端 · ${storeTypeLabels[context.storeType]}` : '门店端';
  }
  return context.tenantId ? '租户管理身份' : '运营端';
};
const currentIdentityType = computed(() => identityTypeLabel(loginUser.value));
const currentIdentityLabel = computed(() => {
  if (loginUser.value.clientCode === 'supply-chain') return '供应链协同系统';
  if (loginUser.value.storeName) return loginUser.value.storeName;
  return loginUser.value.tenantName ?? '运营管理平台';
});
const roleText = computed(() => {
  if (loginUser.value.roles.includes('SUPER_ADMIN')) return '超级管理员';
  return loginUser.value.roleNames?.length
    ? loginUser.value.roleNames.join('、')
    : loginUser.value.roles.join('、') || '管理后台';
});
const identityLabel = (context: IdentityContext) => {
  if (context.clientCode === 'supply-chain') return '供应链协同系统';
  if (!context.tenantId && !context.storeId) return '运营管理平台';
  if (context.identityType === 'platform_admin') return '运营管理平台';
  if (context.storeName) {
    return context.storeName;
  }
  return context.tenantName ?? '租户管理身份';
};
const switchableIdentityContexts = computed(() =>
  (identityContexts.value ?? []).filter(
    (context) => !context.tenantId || context.identityType === 'platform_admin' || Boolean(context.storeId),
  ),
);
const canSwitchIdentity = computed(() =>
  switchableIdentityContexts.value.some((context) => context.identityId !== loginUser.value.identityId),
);
// Icons describe the existing context; they never decide access or switching scope.
const identityIcon = (
  context: Pick<IdentityContext, 'clientCode' | 'tenantId' | 'storeId' | 'storeName' | 'storeType'>,
): 'undertake-delivery' | 'chart-line-board' | 'city' | 'storefront' | 'city-8' => {
  if (context.clientCode === 'supply-chain') return 'undertake-delivery';
  if (context.storeId || context.storeName) return context.storeType === 'factory' ? 'city' : 'storefront';
  return context.tenantId ? 'city-8' : 'chart-line-board';
};
const identityOptions = computed(() =>
  switchableIdentityContexts.value.map((context, index, contexts) => ({
    name: identityLabel(context),
    type: identityTypeLabel(context),
    label: `${identityLabel(context)} · ${identityTypeLabel(context)}`,
    value: context.identityId,
    icon: identityIcon(context),
    sectionStart: index > 0 && Boolean(context.storeId) && !contexts[index - 1]?.storeId,
  })),
);

const handleIdentityChange = async (value: string | number) => {
  const identityId = Number(value);
  if (!canSwitchIdentity.value || switchingIdentity.value) return;
  if (!Number.isFinite(identityId) || identityId === loginUser.value.identityId) return;
  switchingIdentity.value = true;
  try {
    await switchIdentity(identityId);
    // One document navigation preserves full identity initialization without an intermediate route render.
    window.location.replace(router.resolve('/dashboard').href);
  } catch (error) {
    selectedIdentityId.value = loginUser.value.identityId;
    adminFeedback.error(error instanceof Error ? error.message : '业务身份切换失败');
    switchingIdentity.value = false;
  }
};

const loggingOut = ref(false);
const handleLogout = async () => {
  if (loggingOut.value) return;
  loggingOut.value = true;
  try {
    await logout();
    adminFeedback.success('已退出登录');
    await router.replace('/login');
  } finally {
    loggingOut.value = false;
  }
};

onMounted(async () => {
  try {
    identityContexts.value = await listIdentityContexts();
  } catch {
    identityContexts.value = [];
  }
});

const logoutIndicator = useDelayedLoading(() => Boolean(loggingOut.value));
const identityIndicator = useDelayedLoading(() => Boolean(switchingIdentity.value));
</script>

<style scoped>
.top-nav .brand.identity-brand {
  width: auto;
  flex: 0 0 auto;
}

.identity-context {
  min-width: 0;
  max-width: 30vw;
  margin-left: var(--td-comp-margin-l);
  margin-right: var(--td-comp-margin-l);
  padding-left: var(--td-comp-paddingLR-l);
  border-left: 1px solid var(--td-component-stroke);
}

.identity-control {
  width: 240px;
  max-width: 100%;
}

/* The native input and option only need content height for the two-line layout. */
.identity-control :deep(.identity-context-input) {
  height: auto;
  min-height: var(--td-comp-size-xxl);
  padding-top: var(--td-comp-paddingTB-xxs);
  padding-bottom: var(--td-comp-paddingTB-xxs);
}

.identity-control :deep(.identity-context-input > .t-input__prefix:not(.t-input__prefix-icon)) {
  min-width: 0;
  flex: 1;
}

.identity-control :deep(.identity-context-input > .t-input__inner) {
  width: 0;
  flex: none;
}

.identity-icon {
  display: inline-flex;
  width: var(--td-comp-size-xl);
  height: var(--td-comp-size-xl);
  flex: none;
  align-items: center;
  justify-content: center;
  border-radius: var(--td-radius-default);
  font-size: var(--td-font-size-title-medium);
}

.identity-trigger-icon {
  width: var(--td-comp-size-m);
  height: var(--td-comp-size-m);
  margin-right: var(--td-comp-margin-s);
  color: var(--td-brand-color);
  background: #e2edfe;
}

.identity-lines {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: var(--td-comp-margin-xxs);
  text-align: left;
  max-width: 100%;
}

.identity-name {
  overflow: hidden;
  color: var(--td-text-color-primary);
  font: var(--td-font-mark-medium);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.identity-static .identity-toggle {
  visibility: hidden;
}

.brand-context-label {
  width: 100%;
}

.identity-title-row {
  display: flex;
  min-width: 0;
  width: 100%;
  max-width: 100%;
  align-items: center;
  gap: var(--td-comp-margin-l);
}

.identity-title-row .identity-name {
  min-width: 0;
  flex: 0 1 auto;
}

.identity-toggle {
  width: var(--td-comp-size-xxxs);
  height: var(--td-comp-size-xxxs);
  flex: none;
  color: var(--td-text-color-primary);
}

.identity-toggle-open {
  transform: rotate(180deg);
}

.identity-type {
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
  white-space: nowrap;
}

/* The Select popup is teleported outside the header. Keep its rules local to the identity popup. */
:global(.t-popup .zdm-identity-popup.t-popup__content) {
  padding: 0;
  margin: 0;
  max-height: min(600px, calc(100vh - 88px));
  overflow: hidden;
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-large);
  background: var(--td-bg-color-container);
  box-shadow: var(--td-shadow-2);
}

:global(.zdm-identity-popup .t-select__dropdown-inner) {
  /* Leave the 44px heading visible while scrolling long lists. */
  max-height: min(554px, calc(100vh - 134px));
  overflow-y: auto;
}

:global(.zdm-identity-popup .t-select__list) {
  padding: 0;
  background: linear-gradient(90deg, #eef3fc 58px, white 58px);
}

.identity-panel-heading {
  position: relative;
  display: flex;
  height: 44px;
  padding-left: 72px;
  background: linear-gradient(90deg, #eef3fc 58px, white 58px);
  align-items: center;
  border-bottom: 1px solid var(--td-component-border);
  color: var(--td-text-color-primary);
  font: var(--td-font-mark-medium);
}

.identity-panel-heading .t-icon {
  position: absolute;
  left: 20px;
  color: var(--td-brand-color);
  font-size: 22px;
}

:global(.zdm-identity-popup .t-select-option) {
  position: relative;
  height: auto;
  min-height: 60px;
  padding: 12px 16px 12px 12px;
  border-radius: 0;
}

:global(.zdm-identity-popup .t-select-option + .t-select-option) {
  margin-top: 0;
}

:global(.zdm-identity-popup .t-select-option > span) {
  display: block;
  width: 100%;
  min-width: 0;
}

.identity-option-layout {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 26px;
}

.identity-option-layout > .identity-lines {
  flex: 1;
}

.identity-option-icon {
  width: 34px;
  height: 34px;
  color: var(--td-text-color-secondary);
  background: transparent;
}

:global(.zdm-identity-popup .identity-option-icon .identity-glyph) {
  width: 20px;
  height: 20px;
}

:global(.zdm-identity-popup .t-select-option:has(.identity-section-start)) {
  border-top: 1px solid var(--td-component-border);
}

:global(.zdm-identity-popup .t-select-option.t-is-selected:not(.t-is-disabled)) {
  background: var(--td-brand-color);
}

:global(.zdm-identity-popup .t-is-selected :is(.identity-name, .identity-current-check, .identity-option-icon)) {
  color: white;
}

:global(.zdm-identity-popup .t-is-selected .identity-type) {
  color: #e4f1ff;
}

:global(.zdm-identity-popup .t-select-option.t-is-selected.t-is-hover) {
  outline: 1px solid var(--td-brand-color-focus);
  outline-offset: -1px;
}

.identity-control :deep(.identity-context-input.t-input--borderless) {
  border-color: transparent;
  background: transparent;
  box-shadow: none;
}

.brand-context-select:not(.identity-pointer-focus) :deep(.identity-context-input:has(input:focus-visible)) {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 2px;
}

.identity-current-check {
  flex: none;
  width: var(--td-comp-size-xxs);
  height: var(--td-comp-size-xxs);
  color: var(--td-brand-color);
}

.admin-layout > .top-nav .top-actions {
  gap: 12px;
  max-width: 53vw;
}

.user-meta {
  display: flex;
  position: relative;
  flex: 0 1 auto;
  min-width: 0;
  height: 38px;
  align-items: center;
  gap: 10px;
  padding: 0 16px 0 42px;
  border-radius: 24px;
  color: #163861;
  background: #eef5ff;
}

.account-paw {
  position: absolute;
  left: 11px;
  width: 22px;
  color: #f09339;
  transform: rotate(-16deg);
}

.user-name,
.user-role {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-name {
  max-width: 132px;
  font: var(--td-font-mark-medium);
}

.user-role {
  max-width: min(200px, 18vw);
  padding-left: 10px;
  border-left: 1px solid #bbcde4;
  color: #395a83;
  font: var(--td-font-body-small);
}
</style>
