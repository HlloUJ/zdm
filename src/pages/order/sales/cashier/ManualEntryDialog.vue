<template>
  <AdminFormDialog
    ref="editor"
    v-model:visible="visible"
    header="添加商品"
    role="dialog"
    aria-label="添加商品"
    aria-modal="true"
    :data="draft"
    :confirmation="formConfirmation('create')"
    confirm-function="submit"
    :confirm-btn="{ disabled: uploading }"
    :close-on-esc-keydown="!previewUrl"
    @confirm="save"
  >
    <t-form-item label="商品图片">
      <AdminMediaUpload
        :key="imagePickerKey"
        v-model="image"
        title="上传图片"
        :upload="uploadImage"
        :disabled="uploading"
        @removed="discard"
        @preview="(value) => previewUrl = value?.url ?? ''"
      />
    </t-form-item>
    <t-form-item label="商品名称" name="name" required-mark>
      <t-input
        v-model="draft.name"
        :maxlength="200"
        placeholder="请输入商品名称"
        v-bind="fieldFeedback(nameError, nameError)"
      />
    </t-form-item>
    <t-form-item label="规格" name="specification" required-mark>
      <t-input
        v-model="draft.specification"
        :maxlength="500"
        placeholder="请输入规格"
        v-bind="requiredFieldFeedback(draft.specification, '规格', submitted)"
      />
    </t-form-item>
    <t-form-item label="单价" name="price" required-mark>
      <DecimalInput
        v-model="draft.price"
        plain
        large-number
        inputmode="decimal"
        placeholder="请输入单价"
        suffix="元"
        v-bind="fieldFeedback(priceError, priceError)"
        @blur="priceTouched = true"
      />
    </t-form-item>
  </AdminFormDialog>

  <AdminMediaPreviewDialog
    :visible="Boolean(previewUrl)"
    header="商品图片"
    @update:visible="(open) => { if (!open) previewUrl = ''; }"
  >
    <img v-if="previewUrl" :src="previewUrl" alt="商品图片" />
  </AdminMediaPreviewDialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import {
  AdminFormDialog, AdminMediaPreviewDialog, AdminMediaUpload, adminFeedback, type AdminMediaValue,
} from '@/components/foundation';
import { formConfirmation } from '@/components/foundation/actions/confirmation';
import DecimalInput from '@/components/DecimalInput.vue';
import { fieldFeedback, requiredFieldFeedback } from '@/utils/formValidation';
import { normalizeNumeric, numericError } from '@/utils/numericInput';
import { rejectFormSubmission } from '@/utils/submitValidation';
import { discardCashierImage, uploadCashierImage } from './api';
import type { ManualEntry, OrderLine } from './model';

const props = defineProps<{ selectedLines: OrderLine[]; context: string }>();
const visible = defineModel<boolean>('visible', { required: true });
const emit = defineEmits<{ add: [entry: ManualEntry] }>();
const editor = ref<InstanceType<typeof AdminFormDialog>>();
const draft = reactive({ name: '', specification: '', price: '' });
const image = ref<AdminMediaValue>();
const imagePickerKey = ref(0);
const previewUrl = ref('');
const uploading = ref(false);
const submitted = ref(false);
const priceTouched = ref(false);

const nameError = computed(() => {
  if (!submitted.value) return '';
  const name = draft.name.trim();
  if (!name) return '请输入商品名称';
  return props.selectedLines.some((line) => line.name.trim() === name)
    ? '已选商品中已存在同名商品'
    : '';
});
const priceCents = computed(() => {
  if (!draft.price || numericError(draft.price)) return null;
  return Number(normalizeNumeric(draft.price).replace('.', ''));
});
const priceError = computed(() => {
  if (!submitted.value && !priceTouched.value) return '';
  if (!draft.price) return '请输入单价';
  return numericError(draft.price)
    || (Number.isSafeInteger(priceCents.value) ? '' : '数值超出可准确处理的范围');
});

watch(visible, (open) => {
  if (open) return;
  Object.assign(draft, { name: '', specification: '', price: '' });
  if (image.value) discard(image.value);
  image.value = undefined;
  imagePickerKey.value++;
  previewUrl.value = '';
  uploading.value = false;
  submitted.value = false;
  priceTouched.value = false;
});

onBeforeUnmount(() => {
  imagePickerKey.value++;
  if (image.value) discard(image.value);
});

function discard(value: AdminMediaValue) {
  discardCashierImage(props.context, { imageId: value.mediaId, pictureUrl: value.url });
}

async function uploadImage(file: File): Promise<AdminMediaValue> {
  const picker = imagePickerKey.value;
  const url = URL.createObjectURL(file);
  uploading.value = true;
  try {
    const thumbnail = new Image();
    thumbnail.src = url;
    await thumbnail.decode().catch(() => { throw new Error('请选择可预览的图片'); });
    if (imagePickerKey.value !== picker) throw new Error('商品编辑框已关闭');
    const mediaId = await uploadCashierImage(props.context, file);
    if (imagePickerKey.value !== picker) {
      discardCashierImage(props.context, { imageId: mediaId, pictureUrl: url });
      throw new Error('商品编辑框已关闭');
    }
    return { name: file.name, url, mediaId };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  } finally {
    if (imagePickerKey.value === picker) uploading.value = false;
  }
}

async function save() {
  if (!visible.value || uploading.value) return;
  submitted.value = true;
  const name = draft.name.trim();
  const specification = draft.specification.trim();
  const cents = priceCents.value;
  if (nameError.value || !specification || cents === null || priceError.value) {
    await rejectFormSubmission(editor.value);
    return;
  }
  emit('add', { name, specification, cents, pictureUrl: image.value?.url, imageId: image.value?.mediaId });
  image.value = undefined;
  visible.value = false;
  adminFeedback.created('商品');
}
</script>
