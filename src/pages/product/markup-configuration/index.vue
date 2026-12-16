<template>
  <div class="admin-layout">
    <AdminTopNav />
    <div class="admin-shell">
      <AdminSideMenu />
      <main class="page">
        <AdminListLayout class="pricing-list-layout">
          <template #toolbar>
            <div class="list-controls">
              <t-tabs v-if="showTabRail" v-model="activeType" class="configuration-tabs" :list="visibleTabs" />

              <div class="guide-card">
                <div class="guide-setting-section">
                  <div class="guide-setting-copy">
                    <strong>指导价设置</strong>
                    <span>不区分门店级别，仅用于新商品初始化，不影响已保存商品。</span>
                  </div>
                  <t-form ref="guideFormRef" class="guide-setting-form" :data="guideForm" label-width="0">
                    <span><span class="required-star">*</span>价格系数</span>
                    <t-form-item
                      class="guide-form-item"
                      name="priceCoefficient"
                      :rules="guidePriceCoefficientRules"
                      :show-error-message="!numericError(guideForm.priceCoefficient)"
                      :required-mark="false"
                    >
                      <DecimalInput
                        v-model="guideForm.priceCoefficient"
                        class="guide-coefficient-input"
                        large-number
                        :disabled="!canEditGuide"
                        :decimal-places="2"
                        theme="normal"
                        placeholder="请输入价格系数"
                        @change="handleGuideCoefficientChange"
                        @keydown="handlePriceCoefficientKeydown"
                      />
                    </t-form-item>
                    <t-button data-loading-button
                      v-if="canEditGuide"
                      :theme="buttonTheme('save')"
                      :disabled="guideSaving" :loading="guideIndicator"
                      @click="saveGuidePriceSetting"
                    >
                      {{ formConfirmationText('edit') }}
                    </t-button>
                  </t-form>
                </div>
              </div>
            </div>
          </template>
        </AdminListLayout>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useServerFieldValidation } from '@/utils/serverFieldValidation';
import { useContentRequest } from '@/composables/useContentRequest';
import { useDelayedLoading } from '@/composables/useDelayedLoading';
import { formConfirmationText } from '@/components/foundation/actions/confirmation';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { rejectFormSubmission } from '@/utils/submitValidation';
import DecimalInput from '@/components/DecimalInput.vue';
import { numericError } from '@/utils/numericInput';
import type { FormInstanceFunctions, FormRule } from 'tdesign-vue-next';
import { computed, onMounted, reactive, ref, watch } from 'vue';

import AdminTopNav from '@/components/AdminTopNav.vue';
import AdminSideMenu from '@/components/AdminSideMenu.vue';
import { AdminListLayout, adminFeedback } from '@/components/foundation';
import { usePermissionTabs } from '@/composables/usePermissionTabs';
import { hasPermission } from '@/services/adminPermissions';
import { getLoginUser } from '@/services/auth';
import * as finishedPricing from '@/services/finishedMarkupConfigurations';
import * as accessoryPricing from '@/services/accessoryMarkupConfigurations';
import { getSlabGuidePriceSetting, updateSlabGuidePriceSetting } from '@/services/slabMarkupConfigurations';
type PriceConfigurationTab = 'finished' | 'accessory' | 'slab';
const tabs = [
  { label: '成品指导价', value: 'finished' },
  { label: '配件指导价', value: 'accessory' },
  { label: '大板指导价', value: 'slab' },
] as const;
const prefix = 'admin.product-data-center.markup-configuration';
const loginUser = computed(() => getLoginUser());
const activeType = ref<PriceConfigurationTab>('finished');
const commodityPricing = computed(() => (activeType.value === 'accessory' ? accessoryPricing : finishedPricing));
const commodityLabel = computed(() =>
  activeType.value === 'accessory' ? '配件' : activeType.value === 'finished' ? '成品' : '大板',
);
const { visibleTabs, showTabRail } = usePermissionTabs({
  tabs,
  activeTab: activeType,
  canAccess: (tab) => hasPermission(loginUser.value, `${prefix}.${tab.value}.view`),
});
const activePrefix = computed(() => `${prefix}.${activeType.value}`);
const canEditGuide = computed(() => hasPermission(loginUser.value, `${activePrefix.value}.guide-price.edit`));
const listRequest = useContentRequest();
const guideSaving = ref(false);
type PriceCoefficientValue = string | number | undefined;
type PriceCoefficientChangeContext = { type?: string };
type PriceCoefficientKeydownContext = { e?: KeyboardEvent };
const handlePriceCoefficientKeydown = (_value?: unknown, context?: PriceCoefficientKeydownContext) => {
  const event = context?.e;
  if (!event || event.ctrlKey || event.metaKey || event.altKey) return;
  const allowedKeys = ['Backspace', 'Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
  if (/^\d$/.test(event.key) || allowedKeys.includes(event.key)) return;
  if (event.key === '.') {
    const input = event.target as HTMLInputElement | null;
    const selectedText = input?.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0) ?? '';
    if (!input?.value.includes('.') || selectedText.includes('.')) return;
  }
  event.preventDefault();
};
const isValidCoefficientFormat = (value: unknown) => {
  const normalizedValue = String(value ?? '').trim();
  return /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(normalizedValue);
};
const requiredCoefficientRules: FormRule[] = [
  { required: true, message: '请输入价格系数', type: 'error', trigger: 'submit' },
  {
    validator: (value) => Boolean(String(value ?? '').trim()),
    message: '请输入价格系数',
    type: 'error',
    trigger: 'blur',
  },
];
const guidePriceCoefficientRules: FormRule[] = [
  ...requiredCoefficientRules,
  {
    validator: (value) => !String(value ?? '').trim() || (isValidCoefficientFormat(value) && Number(value) >= 1),
    message: '价格系数不能小于1.00',
    type: 'error',
    trigger: 'blur',
  },
];
const formatPriceCoefficientInput = (value: number) => Number(value).toFixed(2);
const guideFormRef = ref<FormInstanceFunctions>();
const guideForm = reactive<{ priceCoefficient: PriceCoefficientValue }>({ priceCoefficient: undefined });
const loadData = async () => {
  const request = listRequest.start();
  try {
    const guideSetting = activeType.value === 'slab'
      ? await getSlabGuidePriceSetting()
      : await commodityPricing.value.getFinishedGuidePriceSetting();
    if (!request.current()) return;
    guideForm.priceCoefficient =
      guideSetting?.priceCoefficient == null ? undefined : formatPriceCoefficientInput(guideSetting.priceCoefficient);
    guideFormRef.value?.clearValidate();
  } catch (error) {
    if (!request.current()) return;
    adminFeedback.error(error instanceof Error ? error.message : '加价配置加载失败');
  } finally {
    request.finish();
  }
};
const beginGuideFeedback = useServerFieldValidation(
  () => Boolean(guideFormRef.value), guideFormRef, () => ({ priceCoefficient: guideForm.priceCoefficient }),
);
const saveGuidePriceSetting = async () => {
  if ((await guideFormRef.value?.validate()) !== true) return rejectFormSubmission(guideFormRef.value);
  if (guideSaving.value) return;
  const coefficient = Number(guideForm.priceCoefficient);
  const reportFieldError = beginGuideFeedback();
  const submittedType = activeType.value;
  guideSaving.value = true;
  try {
    const setting =
      activeType.value !== 'slab'
        ? await commodityPricing.value.updateFinishedGuidePriceSetting(coefficient)
        : await updateSlabGuidePriceSetting(coefficient);
    guideForm.priceCoefficient = formatPriceCoefficientInput(setting.priceCoefficient);
    guideFormRef.value?.clearValidate();
    adminFeedback.actionSuccess({
      action: '修改',
      target: `${commodityLabel.value}指导价设置`,
    });
  } catch (error) {
    if (submittedType !== activeType.value || await reportFieldError(error)) return;
    adminFeedback.error(error instanceof Error ? error.message : '指导价设置保存失败');
  } finally {
    guideSaving.value = false;
  }
};
const handleGuideCoefficientChange = (_value?: unknown, context?: PriceCoefficientChangeContext) => {
  if (context?.type === 'props') return;
  if (
    !String(guideForm.priceCoefficient ?? '').trim() ||
    (isValidCoefficientFormat(guideForm.priceCoefficient) && Number(guideForm.priceCoefficient) >= 1)
  ) {
    guideFormRef.value?.clearValidate(['priceCoefficient']);
  }
};
watch(activeType, loadData);
onMounted(loadData);
const guideIndicator = useDelayedLoading(() => Boolean(guideSaving.value));
</script>

<style scoped>
.guide-card {
  padding-bottom: var(--td-comp-margin-l);
  border-bottom: 1px solid var(--td-component-border);
}
.pricing-list-layout {
  grid-template-columns: minmax(0, 1fr);
}
.list-controls {
  min-width: 0;
  display: grid;
  width: 100%;
  gap: var(--td-comp-margin-xxl);
}
.guide-setting-section,
.guide-setting-form,
.guide-setting-copy {
  display: flex;
}
.guide-setting-section {
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--td-comp-margin-xl);
}
.guide-setting-copy {
  font: var(--td-font-body-medium);
  flex-direction: column;
  gap: var(--td-comp-margin-xs);
  color: var(--td-text-color-secondary);
}
.guide-setting-copy strong {
  color: var(--td-text-color-primary);
}
.guide-setting-form {
  align-items: center;
  gap: var(--td-comp-margin-m);
  white-space: nowrap;
}
.required-star {
  margin-right: 2px;
  color: var(--td-error-color);
}
.guide-coefficient-input {
  width: 160px;
}
.guide-form-item {
  margin-bottom: 0;
}
.table-actions {
  gap: var(--td-comp-margin-m) var(--td-comp-margin-l);
}
.price-level-select,
.price-coefficient-input {
  width: 100%;
}
</style>
