<template>
  <div class="admin-layout">
    <AdminTopNav />
    <div class="admin-shell">
      <AdminSideMenu />
      <main class="page">
        <section class="guide">
          <header>
            <h1 class="form-section-title">指导价设置</h1>
            <div class="hint">指导价不区分门店级别。门店级别价格请在「门店级别价格系数」中设置。</div>
          </header>
          <div v-if="current" class="split" :class="{ single: !showTabRail }">
            <div v-if="showTabRail" class="choices configuration-tabs" role="group" aria-label="指导价类型">
              <button
                v-for="tab in visibleTabs" :key="tab.value" type="button"
                :aria-pressed="activeType === tab.value"
                @click="activeType = tab.value"
              >
                <span class="kind">{{ tab.label }}</span>
                <span class="saved">{{ saved[tab.value] ?? '—' }}</span>
                <ChevronRightIcon aria-hidden="true" />
              </button>
            </div>
            <article :key="activeType">
              <h2>{{ current.label }}</h2>
              <t-form ref="guideFormRef" class="guide-setting-form" :data="guideForm" label-width="80px" label-align="left">
                <t-form-item
                  label="价格系数" name="priceCoefficient" required-mark
                  :rules="guidePriceCoefficientRules"
                  :show-error-message="!numericError(guideForm.priceCoefficient)"
                >
                  <DecimalInput
                    v-model="guideForm.priceCoefficient"
                    :paste-rule="pricePaste.guideSetting"
                    class="guide-coefficient-input"
                    large-number
                    :disabled="!canEditGuide || !ready || guideSaving"
                    :decimal-places="2"
                    theme="normal"
                    placeholder="请输入价格系数"
                    @change="handleGuideCoefficientChange"
                    @keydown="handlePriceCoefficientKeydown"
                  />
                </t-form-item>
              </t-form>
              <div class="inline-example">以成本价 ¥100.00 为例，指导价为 <b>{{ example }}</b></div>
              <t-button v-if="failed[activeType]" class="save" variant="outline" @click="load(activeType)">
                重新加载
              </t-button>
              <t-button
                v-else-if="canEditGuide" class="save" data-loading-button
                :theme="buttonTheme('save')" :disabled="!ready || guideSaving" :loading="guideIndicator"
                @click="saveGuidePriceSetting"
              >
                {{ formConfirmationText('edit') }}
              </t-button>
            </article>
          </div>
        </section>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { pricePaste } from '@/utils/pricePaste';
import { useServerFieldValidation } from '@/utils/serverFieldValidation';
import { ChevronRightIcon } from 'tdesign-icons-vue-next';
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
import { adminFeedback } from '@/components/foundation';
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
const prefix = 'supply-chain.product-pricing.guide-price-setting';
const loginUser = computed(() => getLoginUser());
const activeType = ref<PriceConfigurationTab>('finished');
const { visibleTabs, showTabRail } = usePermissionTabs({
  tabs,
  activeTab: activeType,
  canAccess: () => hasPermission(loginUser.value, `${prefix}.view`),
});
const canEditGuide = computed(() => hasPermission(loginUser.value, `${prefix}.save`));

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

const current = computed(() => visibleTabs.value.find(tab => tab.value === activeType.value));
const read = {
  finished: finishedPricing.getFinishedGuidePriceSetting,
  accessory: accessoryPricing.getFinishedGuidePriceSetting,
  slab: getSlabGuidePriceSetting,
};
const update = {
  finished: finishedPricing.updateFinishedGuidePriceSetting,
  accessory: accessoryPricing.updateFinishedGuidePriceSetting,
  slab: updateSlabGuidePriceSetting,
};

// Undefined is still loading. A null setting can be initialized by an authorized editor.
const saved = reactive<Partial<Record<PriceConfigurationTab, string | null>>>({});
const failed = reactive<Partial<Record<PriceConfigurationTab, boolean>>>({});
const ready = computed(() => saved[activeType.value] !== undefined);
const example = computed(() => {
  const value = guideForm.priceCoefficient;
  return isValidCoefficientFormat(value) && Number(value) >= 1 ? '¥' + (Number(value) * 100).toFixed(2) : '—';
});

async function load(type: PriceConfigurationTab) {
  failed[type] = false;
  try {
    const setting = await read[type]();
    saved[type] = setting?.priceCoefficient == null ? null : formatPriceCoefficientInput(setting.priceCoefficient);
  } catch (error) {
    failed[type] = true;
    adminFeedback.error(error instanceof Error ? error.message : '指导价加载失败');
  }
}
onMounted(() => {
  for (const tab of visibleTabs.value) void load(tab.value);
});
watch([activeType, () => saved[activeType.value]], ([type]) => {
  guideForm.priceCoefficient = saved[type] ?? undefined;
  guideFormRef.value?.clearValidate();
});

const beginGuideFeedback = useServerFieldValidation(
  () => Boolean(guideFormRef.value), guideFormRef, () => ({ priceCoefficient: guideForm.priceCoefficient }),
);
const saveGuidePriceSetting = async () => {
  const submitted = current.value;
  if (!submitted || !ready.value || !canEditGuide.value || guideSaving.value) return;
  const form = guideFormRef.value;
  const valid = await form?.validate();
  if (!form || form !== guideFormRef.value || guideSaving.value) return;
  if (valid !== true) return rejectFormSubmission(form);
  const reportFieldError = beginGuideFeedback();
  guideSaving.value = true;
  try {
    const setting = await update[submitted.value](Number(guideForm.priceCoefficient));
    const formatted = formatPriceCoefficientInput(setting.priceCoefficient);
    saved[submitted.value] = formatted;
    if (submitted.value === activeType.value) {
      guideForm.priceCoefficient = formatted;
      form.clearValidate();
    }
    adminFeedback.actionSuccess({ action: '修改', target: `${submitted.label}设置` });
  } catch (error) {
    if (submitted.value === activeType.value && await reportFieldError(error)) return;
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
const guideIndicator = useDelayedLoading(() => Boolean(guideSaving.value));
</script>

<style scoped>
.guide {
  max-width:960px;
  padding: 0 32px 32px;
  background:var(--td-bg-color-container);
  border-radius:var(--zdm-admin-card-radius);
  color:var(--td-text-color-primary);
  font:var(--td-font-body-medium);
  font-variant-numeric:tabular-nums;
  display:flow-root;
}
h1 { font:var(--td-font-title-large); font-weight:400; }
h2 { font:var(--td-font-title-medium); margin:0; }
.hint,.saved,.inline-example { color:var(--td-text-color-secondary); }
.guide > header { margin-bottom:24px; }
.kind { font:var(--td-font-mark-medium); }
.split { display:grid; grid-template-columns: 32% 1fr; border-top:1px solid var(--td-component-stroke); padding-top:24px; }
.choices { padding-right:24px; border-right:1px solid var(--td-component-stroke); }
.choices button {
  display:flex; padding:0 16px; background:transparent; border:0; width:100%; align-items:center;
  gap:12px; height:64px; color:inherit; font:inherit; cursor:pointer;
}
.choices button { border-radius:var(--td-radius-default); }
.choices button:hover { background:var(--td-bg-color-container-hover); }
.choices button[aria-pressed=true] { background:var(--td-brand-color-light); color:var(--td-brand-color); }
.saved { margin-left:auto; }
[aria-pressed=true] .saved { color:inherit; }
.split article { padding:8px 40px; display:grid; gap:24px; justify-items:start; }
.inline-example { margin-left:80px; }
.inline-example b { color:var(--td-brand-color); font:var(--td-font-mark-medium); }
.save { margin-left:80px; }
.split.single { grid-template-columns:minmax(0, 560px); }
.single article { padding-inline:0; }
.guide-setting-form { width:100%; min-width:0; margin-bottom:calc(-1 * var(--td-line-height-body-medium)); }
.guide-coefficient-input { width:100%; }
.saved { overflow-wrap:anywhere; }
.choices button .kind { flex:none; }
.choices button svg { flex:none; }
@media(max-width:1200px) {
  .split article { padding-right:0; }
  .choices { padding-right:12px; }
  .choices button { gap:4px; padding:0 8px; }
}
</style>
