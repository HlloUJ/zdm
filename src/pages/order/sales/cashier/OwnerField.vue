<template>
  <div ref="field" class="owner-field">
    <button v-if="!editing" ref="trigger" class="owner-trigger" type="button"
      aria-haspopup="listbox" :title="'订单负责人：' + modelValue.name" @click="open">
      <span class="owner-label">订单负责人：</span>
      <span class="owner-value">{{ modelValue.name }}</span><ChevronDownIcon aria-hidden="true" />
    </button>
    <template v-else>
      <span class="owner-label">订单负责人：</span>
      <t-select class="owner-picker" size="small" aria-label="订单负责人"
        :value="selectedId" :options="options" :loading="loading" :popup-visible="visible"
        :placeholder="controlPlaceholder('订单负责人', 'select')" :popup-props="{ placement: 'top-left' }"
        @change="select" @popup-visible-change="onVisible" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { ChevronDownIcon } from 'tdesign-icons-vue-next';
import { adminFeedback } from '@/components/foundation';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import { listCashierOwners, type CashierOwner } from './api';

const props = defineProps<{ modelValue: CashierOwner; context: string }>();
const emit = defineEmits<{ 'update:modelValue': [owner: CashierOwner] }>();
const staff = ref<CashierOwner[]>([]);
const options = computed(() => staff.value.map(({ id, name }) => ({ value: id, label: name })));
const selectedId = computed(() => staff.value.find(item => item.id === props.modelValue.id)?.id ?? '');
const editing = ref(false);
const visible = ref(false);
const loading = ref(false);
const trigger = ref<HTMLButtonElement>();
const field = ref<HTMLElement>();
let request: AbortController | undefined;

async function open() {
  const controller = new AbortController();
  request = controller;
  staff.value = [];
  editing.value = loading.value = true;
  await nextTick();
  if (controller.signal.aborted) return;
  field.value?.querySelector('input')?.focus();
  visible.value = true;
  try {
    const result = await listCashierOwners(props.context, controller.signal);
    if (!controller.signal.aborted) staff.value = result;
  } catch (error) {
    if (controller.signal.aborted) return;
    closePicker();
    adminFeedback.actionError({ action: '加载', target: '门店员工', error });
  } finally {
    if (request === controller) loading.value = false;
  }
}
function closePicker(restore = true) {
  if (!editing.value) return false;
  request?.abort();
  visible.value = editing.value = false;
  if (restore) nextTick(() => trigger.value?.focus({ preventScroll: true }));
  return true;
}
function select(value: unknown) {
  const person = staff.value.find(item => item.id === value);
  if (person) emit('update:modelValue', person);
  closePicker();
}
function onVisible(show: boolean, context: { trigger?: string }) {
  if (!show) closePicker(context?.trigger !== 'document');
}
onBeforeUnmount(() => request?.abort());
defineExpose({ closePicker });
</script>

<style scoped>
.owner-field, .owner-trigger, .owner-label {
  display: flex;
  align-items: center;
  min-inline-size: 0;
}
.owner-field { max-inline-size: 100%; margin-inline: var(--td-comp-margin-xs) auto; }
.owner-trigger {
  min-block-size: var(--td-comp-size-xs);
  padding: 0;
  background: none;
  border: 0;
  cursor: pointer;
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
}
.owner-trigger:hover { color: var(--td-text-color-primary); }
.owner-trigger:focus-visible { outline: 2px solid var(--td-brand-color); outline-offset: 2px; }
.owner-label {
  flex: none;
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
  gap: var(--td-comp-margin-xs);
}
.owner-trigger .owner-label { color: inherit; }
.owner-value { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.owner-trigger > svg { flex: none; margin-inline-start: var(--td-comp-margin-xxs); }
.owner-picker { inline-size: 10em; min-inline-size: 0; }
</style>
