<template>
  <div ref="field" class="owner-field" :class="{ 'owner-field--secondary': plan === 1, 'owner-field--split': plan === 5 }" @keydown.esc.capture.stop.prevent="close()">
    <button v-if="!editing" ref="trigger" class="owner-trigger" type="button"
      aria-haspopup="listbox" :title="'订单负责人：' + selected" @click="open">
      <span class="owner-label"><UserIcon v-if="plan === 3 || plan === 4" />订单负责人：</span>
      <span class="owner-value">{{ selected }}</span><ChevronDownIcon aria-hidden="true" />
    </button>
    <template v-else>
      <span class="owner-label"><UserIcon v-if="plan === 3 || plan === 4" />订单负责人：</span>
      <t-select class="owner-picker" size="small" aria-label="订单负责人"
        :value="modelValue" :options="staff" :popup-visible="visible"
        placeholder="请选择订单负责人" :popup-props="{ placement: 'top-left' }"
        @change="select" @popup-visible-change="onVisible" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { ChevronDownIcon, UserIcon } from 'tdesign-icons-vue-next';

const props = defineProps<{
  plan: number;
  modelValue: string;
  staff: { label: string; value: string }[];
}>();
const emit = defineEmits<{ 'update:modelValue': [id: string] }>();
const selected = computed(() => props.staff.find(s => s.value === props.modelValue)?.label);
const editing = ref(false);
const visible = ref(false);
const trigger = ref<HTMLButtonElement>();
const field = ref<HTMLElement>();
async function open() {
  editing.value = true;
  await nextTick();
  field.value?.querySelector("input")?.focus();
  visible.value = true;
}
function close(restore = true) {
  visible.value = false;
  editing.value = false;
  if (restore) nextTick(() => trigger.value?.focus({ preventScroll: true }));
}
function select(value: string) {
  emit('update:modelValue', value);
  close();
}
function onVisible(show: boolean, context: { trigger?: string }) {
  if (!show && editing.value) close(context?.trigger !== 'document');
}
</script>

<style scoped>
.owner-field, .owner-trigger, .owner-label {
  display: flex;
  align-items: center;
  min-inline-size: 0;
}
.owner-field { max-inline-size: 100%; margin-inline-start: var(--td-comp-margin-xs); }
.owner-trigger {
  min-block-size: var(--td-comp-size-xs);
  padding: 0;
  background: none;
  border: 0;
  cursor: pointer;
  color: var(--td-brand-color);
  font: var(--td-font-mark-medium);
}
.owner-trigger:hover { color: var(--td-brand-color-hover); }
.owner-trigger:focus-visible { outline: 2px solid var(--td-brand-color); outline-offset: 2px; }
.owner-label {
  flex: none;
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-medium);
  gap: var(--td-comp-margin-xs);
}
.owner-field--secondary :is(.owner-trigger, .owner-label) {
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
}
.owner-field--secondary .owner-trigger:hover,
.owner-field--secondary .owner-trigger:hover .owner-label { color: var(--td-text-color-primary); }
.owner-value { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.owner-trigger > svg { flex: none; margin-inline-start: var(--td-comp-margin-xxs); }
.owner-picker { inline-size: 10em; min-inline-size: 0; }
.owner-field--split, .owner-field--split .owner-trigger { flex: 1 1 100%; }
.owner-field--split .owner-label { margin-inline-end: auto; }
</style>
