<template>
  <t-form ref="form" class="login-form" :data="model" :rules="rules" label-width="0" @submit="submit">
    <t-form-item name="phone">
      <t-input v-model="model.phone" size="large" placeholder="请输入手机号" clearable :maxlength="11"
        :input-props="{ inputmode: 'tel', autocomplete: 'off', 'aria-label': '手机号' }">
        <template #prefix-icon><MobileIcon /></template>
      </t-input>
    </t-form-item>
    <t-form-item name="verifyCode">
      <div class="code-row">
        <t-input :model-value="model.verifyCode" size="large" clearable placeholder="请输入验证码"
          :input-props="{ inputmode: 'numeric', autocomplete: 'off', 'aria-label': '验证码' }"
          @update:model-value="setCode" />
        <t-button :theme="buttonTheme('verification-code')" size="large" variant="outline"
          :disabled="remaining > 0" @click="send">{{ remaining ? remaining + 's' : '获取验证码' }}</t-button>
      </div>
    </t-form-item>
    <div class="remember"><t-checkbox v-model="model.rememberAccount">记住账号</t-checkbox></div>
    <t-form-item>
      <t-button :theme="buttonTheme('login')" block size="large" type="submit">登录</t-button>
    </t-form-item>
    <div v-if="feedback" role="status" class="demo-result">
      <t-message theme="success" :close-btn="true" @close="feedback = ''">{{ feedback }}</t-message>
    </div>
  </t-form>
</template>

<script setup lang="ts">
import { reactive, ref, watch, onBeforeUnmount } from 'vue';
import type { FormInstanceFunctions, FormRule, SubmitContext } from 'tdesign-vue-next';
import { MobileIcon } from 'tdesign-icons-vue-next';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';

const form = ref<FormInstanceFunctions>();
const model = reactive({ phone: '', verifyCode: '', rememberAccount: false });
const rules: Record<string, FormRule[]> = {
  phone: [
    { required: true, message: '请输入手机号', type: 'error', trigger: 'blur' },
    { pattern: /^1[3-9]\d{9}$/, message: '请输入正确的11位手机号', type: 'error', trigger: 'blur' },
  ],
  verifyCode: [
    { required: true, message: '请输入验证码', type: 'error', trigger: 'blur' },
    { pattern: /^\d{6}$/, message: '请输入6位数字验证码', type: 'error', trigger: 'blur' },
  ],
};
const feedback = ref('');
const remaining = ref(0);
let timer: number | undefined;
for (const field of ['phone', 'verifyCode'] as const) {
  watch(() => model[field], () => {
    form.value?.clearValidate([field]);
    feedback.value = '';
  });
}
function setCode(value: unknown) {
  model.verifyCode = String(value ?? '').replace(/\D/g, '').slice(0, 6);
}
async function send() {
  if (remaining.value || await form.value?.validate({ fields: ['phone'] }) !== true) return;
  remaining.value = 60;
  feedback.value = '设计预览未发送短信，可输入任意六位数字';
  timer = window.setInterval(() => {
    if (--remaining.value === 0) window.clearInterval(timer);
  }, 1000);
}
function submit({ validateResult }: SubmitContext) {
  feedback.value = validateResult === true ? '模拟登录成功，未连接真实账号' : '';
}
onBeforeUnmount(() => window.clearInterval(timer));
</script>
