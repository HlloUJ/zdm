<template>
  <StoneLoginScene>
    <t-form
      ref="formRef"
      class="login-form"
      :data="formData"
      :rules="FORM_RULES"
      label-width="0"
      @submit="onSubmit"
    >
      <t-form-item name="phone">
        <t-input v-model="formData.phone" size="large" clearable :maxlength="11" placeholder="请输入手机号">
          <template #prefix-icon>
            <MobileIcon />
          </template>
        </t-input>
      </t-form-item>

      <t-form-item name="verifyCode">
        <div class="code-row">
          <t-input
            :model-value="formData.verifyCode"
            size="large"
            clearable
            placeholder="请输入验证码"
            @update:model-value="normalizeVerifyCode"
          />
          <t-button
            :theme="buttonTheme('verification-code')"
            size="large"
            variant="outline"
            :disabled="countDown > 0"
            @click="sendCode"
          >
            {{ countDown > 0 ? `${countDown}s` : '获取验证码' }}
          </t-button>
        </div>
      </t-form-item>

      <div class="remember">
        <t-checkbox v-model="formData.rememberAccount">记住账号</t-checkbox>
      </div>

      <t-form-item>
        <t-button data-loading-button :theme="buttonTheme('login')" block size="large" type="submit" :disabled="submitting" :loading="submitIndicator">登录</t-button>
      </t-form-item>
    </t-form>
  </StoneLoginScene>
</template>

<script setup lang="ts">
import { MobileIcon } from 'tdesign-icons-vue-next';
import StoneLoginScene from './StoneLoginScene.vue';
import { useServerFieldValidation } from '@/utils/serverFieldValidation';
import { useDelayedLoading } from '@/composables/useDelayedLoading';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { rejectFormSubmission } from '@/utils/submitValidation';
import { adminFeedback } from '@/components/foundation';
import type { FormInstanceFunctions, FormRule, SubmitContext } from 'tdesign-vue-next';
import { onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { login } from '@/services/auth';
import { getFirstAccessiblePath } from '@/services/adminPermissions';

const router = useRouter();
const countDown = ref(0);
const submitting = ref(false);
const formRef = ref<FormInstanceFunctions>();
let timer: number | undefined;

const PHONE_PATTERN = /^1[3-9]\d{9}$/;
const VERIFY_CODE_PATTERN = /^\d{6}$/;
const FORM_RULES: Record<string, FormRule[]> = {
  phone: [
    { required: true, message: '请输入手机号', type: 'error', trigger: 'blur' },
    { pattern: PHONE_PATTERN, message: '请输入正确的11位手机号', type: 'error', trigger: 'blur' },
  ],
  verifyCode: [
    { required: true, message: '请输入验证码', type: 'error', trigger: 'blur' },
    { pattern: VERIFY_CODE_PATTERN, message: '请输入6位数字验证码', type: 'error', trigger: 'blur' },
  ],
};

const formData = reactive({
  phone: '',
  verifyCode: '',
  rememberAccount: false,
});

for (const field of ['phone', 'verifyCode'] as const) {
  watch(() => formData[field], () => formRef.value?.clearValidate([field]));
}

const stopCounter = () => {
  if (timer) {
    window.clearInterval(timer);
    timer = undefined;
  }
};

const startCounter = () => {
  countDown.value = 60;
  stopCounter();
  timer = window.setInterval(() => {
    countDown.value -= 1;
    if (countDown.value <= 0) {
      countDown.value = 0;
      stopCounter();
    }
  }, 1000);
};

const normalizeVerifyCode = (value: unknown) => {
  formData.verifyCode = String(value ?? '')
    .replace(/\D/g, '')
    .slice(0, 6);
};

const sendCode = async () => {
  if (countDown.value > 0) return;

  const validateResult = await formRef.value?.validate({ fields: ['phone'] });
  if (validateResult === true) {
    startCounter();
  } else {
    await rejectFormSubmission(formRef.value);
  }
};

const beginOnSubmitFeedback = useServerFieldValidation(
  () => true, formRef,
  () => ({ phone: formData.phone, verifyCode: formData.verifyCode }),
);
const onSubmit = async (ctx: SubmitContext) => {
  if (submitting.value) return;
  if (ctx.validateResult !== true) return rejectFormSubmission(formRef.value);

  submitting.value = true;
  const reportFieldError = beginOnSubmitFeedback();
  try {
    const result = await login({
      phone: formData.phone,
      verifyCode: formData.verifyCode,
    });
    await router.push(getFirstAccessiblePath(result.user) || '/dashboard');
  } catch (error) {
    if (await reportFieldError(error)) return;
    adminFeedback.error(error instanceof Error ? error.message : '登录失败，请稍后重试');
  } finally {
    submitting.value = false;
  }
};

onBeforeUnmount(stopCounter);

const submitIndicator = useDelayedLoading(() => Boolean(submitting.value));
</script>

<style scoped>
.login-form { position: relative; }
.code-row { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) 128px; gap: 14px; }
.remember { display: flex; margin-bottom: 24px; }
@media (max-width: 440px) {
  .code-row { grid-template-columns: minmax(0, 1fr) 112px; gap: 8px; }
}
</style>
