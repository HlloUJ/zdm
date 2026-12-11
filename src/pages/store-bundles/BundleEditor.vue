<template>
  <AdminFormDialog
    ref="form"
    visible
    :data="{ members }"
    header=""
    :aria-label="original ? '编辑组合套装' : '新增组合套装'"
    :close-btn="false"
    dialog-class-name="ds-dialog"
    mode="full-screen"
    width="100%"
    form-layout="custom"
    :confirmation="{ kind: 'form', mode: original ? 'edit' : 'create' }"
    confirm-function="save"
    :confirm-btn="{ loading: saving }"
    :cancel-btn="original ? undefined : '退出（或按ESC键）'"
    @confirm="save"
    @update:visible="
      (v) => {
        if (!v && !saving) emit('cancel');
      }
    "
  >
    <DragSelection
      :products="catalog"
      :trees="trees"
      :members="members"
      :selected="selected"
      :editing="Boolean(original)"
      :valid-quantities="valid"
      :error-message="error"
      @detail="emit('detail', $event)"
      @add="add"
      @remove="remove"
      @quantity="changeQuantity"
    />
  </AdminFormDialog>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue';
import AdminFormDialog from '@/components/foundation/official/AdminFormDialog.vue';
import { rejectFormSubmission } from '@/utils/submitValidation';
import { adminFeedback } from '@/components/foundation/feedback/adminFeedback';
import type { CategoryNode } from '@/services/storeSelectionCenter';
import DragSelection from './editor/DragSelection.vue';
import { unavailableState, type Bundle, type Member, type Product } from './bundleModel';
import { saveBundle } from './api';
import './editor/editor.css';
const props = defineProps<{
  original?: Bundle;
  catalog: Product[];
  trees: Record<'finished' | 'accessory', CategoryNode[]>;
  context: string;
}>();
const emit = defineEmits<{ cancel: []; saved: [id: number]; detail: [product: Product] }>();
const form = ref<InstanceType<typeof AdminFormDialog> | null>(null);
const members = ref<Member[]>((props.original?.members ?? []).map((m) => ({ ...m })));
const error = ref(''),
  saving = ref(false);
const selected = computed(() => new Set(members.value.map((m) => m.product.id)));
const valid = computed(() =>
  members.value.every((m) => Number.isSafeInteger(m.quantity) && m.quantity > 0 && m.quantity <= 2147483647),
);
function add(p: Product) {
  if (saving.value || selected.value.has(p.id) || unavailableState(p)) return;
  members.value.push({ product: p, quantity: 1 });
  error.value = '';
}
function refreshProduct(product: Product) {
  const member = members.value.find((item) => item.product.id === product.id);
  if (member) member.product = product;
}
function remove(p: Product) {
  if (saving.value) return;
  members.value = members.value.filter((m) => m.product.id !== p.id);
  error.value = '';
}
function changeQuantity(p: Product, q: number) {
  const m = members.value.find((m) => m.product.id === p.id);
  if (m && p.kind !== '服务' && !saving.value) {
    m.quantity = q;
    error.value = '';
  }
}
async function save() {
  if (saving.value) return;
  error.value = members.value.length < 2 ? '每套至少包含两款不同商品' : !valid.value ? '默认数量须为正整数' : '';
  if (error.value) {
    await rejectFormSubmission(form.value);
    return;
  }
  saving.value = true;
  try {
    const id = await saveBundle(props.context, props.original?.id, members.value);
    if (!props.original) members.value = [];
    emit('saved', id);
  } catch (e) {
    const reason = e instanceof Error ? e.message : '操作失败';
    if (['组合已存在', '每套至少包含两款不同商品', '默认数量须为正整数', '商品当前不可挑选'].includes(reason)) {
      error.value = reason;
      await rejectFormSubmission(form.value);
    } else adminFeedback.error(reason);
  } finally {
    saving.value = false;
  }
}
defineExpose({ add, refreshProduct, selected });
</script>
