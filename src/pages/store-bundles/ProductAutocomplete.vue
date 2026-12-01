<template>
  <TAutoComplete
    class="bh-product-autocomplete"
    :value="keyword"
    clearable
    :filterable="false"
    :options="options"
    :placeholder="controlPlaceholder('商品名称/ID')"
    :input-props="{ autocomplete: 'off' }"
    :popup-props="popup"
    data-query-search-scope="商品名称/ID"
    @change="typeKeyword"
    @focus="focusInput"
    @select="choose"
    @keydown="handleKey"
  >
    <template #option="{ option }">
      <span v-if="catalog" class="ds-product-suggestion ds-catalog-suggestion">
        <small>{{ option.displayId }}</small> {{ option.name }}
      </span>
      <span v-else class="ds-product-suggestion"
        ><span>{{ option.name }}</span
        ><small>ID {{ option.displayId }}</small></span
      >
    </template>
  </TAutoComplete>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { AutoComplete as TAutoComplete, type PopupProps } from 'tdesign-vue-next';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import type { Product } from './bundleModel';

const props = defineProps<{ keyword: string; matches: Product[]; attach?: PopupProps['attach']; catalog?: boolean }>();
const allowSuggestions = defineModel<boolean>('allowSuggestions', { default: false });
const emit = defineEmits<{ input: [value: string]; choose: [product: Product]; enter: [] }>();
const options = computed(() =>
  props.matches.map((product) => ({ text: product.id, name: product.name, displayId: product.displayId })),
);
const popup = computed<PopupProps>(() => ({
  attach: props.attach,
  overlayClassName: props.catalog ? 'ds-catalog-suggestions-popup' : 'ds-suggestions-popup',
  ...(props.catalog && {
    overlayInnerStyle: { width: 'auto' },
    popperOptions: {
      modifiers: [{ name: 'preventOverflow', options: { boundary: [], rootBoundary: 'viewport', padding: 12 } }],
    },
  }),
  ...(!allowSuggestions.value || !options.value.length ? { visible: false } : {}),
}));
let navigating = false;

function focusInput() {
  navigating = false;
  allowSuggestions.value = true;
}
function typeKeyword(value: string, context?: { e?: Event }) {
  // TDesign 在选中时也触发 change，由 select 统一回填名称和商品 ID。
  if (value && (context?.e instanceof MouseEvent || (context?.e instanceof KeyboardEvent && context.e.key === 'Enter')))
    return;
  navigating = false;
  allowSuggestions.value = true;
  emit('input', value);
}
function dismiss() {
  navigating = false;
  allowSuggestions.value = false;
}
function choose(id: string) {
  const product = props.matches.find((item) => item.id === id);
  if (!allowSuggestions.value || !product) return;
  dismiss();
  emit('choose', product);
}
function handleKey(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) {
    event.stopPropagation();
    return;
  }
  if (event.key === 'Escape' && allowSuggestions.value && options.value.length) {
    event.stopPropagation();
    dismiss();
    return;
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') navigating = true;
  if (event.key !== 'Enter') return;
  event.preventDefault();
  if (navigating && allowSuggestions.value && options.value.length) return;
  event.stopPropagation();
  dismiss();
  emit('enter');
}
</script>
<style>
.bh-product-autocomplete {
  width: 100%;
  min-width: 0;
}
.ds-product-suggestion {
  display: flex;
  gap: var(--td-comp-margin-l);
  align-items: baseline;
  justify-content: space-between;
}
.ds-product-suggestion > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ds-product-suggestion small {
  flex: none;
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
}
.ds-suggestions-popup {
  max-width: min(440px, calc(100vw - 32px));
}
.ds-catalog-suggestions-popup {
  width: max-content;
  max-width: calc(100vw - 24px);
}
.ds-catalog-suggestions-popup .t-popup__content {
  scrollbar-width: none;
}
.ds-catalog-suggestions-popup .t-popup__content::-webkit-scrollbar {
  display: none;
}
.ds-catalog-suggestions-popup .t-select-option {
  height: auto;
  min-height: var(--td-comp-size-s);
}
.ds-catalog-suggestions-popup .t-select-option > .ds-catalog-suggestion {
  display: block;
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
