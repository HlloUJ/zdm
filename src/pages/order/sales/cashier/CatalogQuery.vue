<template>
  <form ref="searchForm" class="catalog-query" role="search" aria-label="待选商品查询" @submit.prevent="submit">
    <t-auto-complete
      :value="draft.keyword"
      :options="suggestions"
      :popup-props="suggestionPopup"
      :filterable="false"
      :autofocus="autofocus"
      :placeholder="controlPlaceholder(searchScope)"
      :input-props="{ autocomplete: 'off', ariaLabel: searchScope, maxlength: 200 }"
      :data-query-search-scope="searchScope"
      size="large"
      clearable
      @focus="suggestionsDismissed = false"
      @change="typeKeyword"
      @select="selectSuggestion"
      @clear="clearSearch"
    >
      <template #prefix-icon><SearchIcon /></template>
      <template #option="{ option }">
        <div class="catalog-query-option">
          <ProductPicture
            class="bo-thumb catalog-query-option__picture"
            :class="{ 'bo-thumb--service': option.kind === '服务' }"
            :picture="option.picture"
          />
          <span class="catalog-query-option__name" :title="option.name">{{ option.name }}</span>
          <span class="bo-meta catalog-query-option__id">{{ option.displayId }}</span>
        </div>
      </template>
    </t-auto-complete>
  </form>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { SearchIcon } from 'tdesign-icons-vue-next';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import ProductPicture from './ProductPicture.vue';
import { searchCashierCatalog } from './api';
import { defaultQuery, type Product, type Query } from './model';

const searchScope = '商品名称/ID/服务';
const props = defineProps<{
  context: string;
  autofocus: boolean;
}>();
const emit = defineEmits<{
  search: [query: Query];
}>();

const draft = ref(defaultQuery());
const searchForm = ref<HTMLFormElement>();
const suggestionsDismissed = ref(true);
const matches = ref<Product[]>([]);
const suggestions = computed(() => matches.value.map(({ id, displayId, name, picture, kind }) => ({
  text: id, displayId, name, picture, kind,
})));
const suggestionPopup = computed(() => ({
  overlayClassName: 'cashier-query-suggestions',
  ...(suggestionsDismissed.value || !suggestions.value.length ? { visible: false } : {}),
}));

function closeSuggestions() {
  const openSuggestions = !suggestionsDismissed.value && suggestions.value.length > 0
    && Boolean(document.querySelector('.cashier-query-suggestions')?.getClientRects().length);
  suggestionsDismissed.value = true;
  return openSuggestions;
}
function reset() {
  draft.value = defaultQuery();
  matches.value = [];
  closeSuggestions();
  focus();
}

function focus() {
  searchForm.value?.querySelector('input')?.focus();
}

defineExpose({ closeSuggestions, reset, focus });

watch(() => [draft.value.keyword.trim(), suggestionsDismissed.value] as const, ([keyword, dismissed], _, onCleanup) => {
  matches.value = [];
  if (!keyword || dismissed || draft.value.productId) return;
  const controller = new AbortController();
  const timer = window.setTimeout(async () => {
    try {
      const data = await searchCashierCatalog(props.context, { keyword }, controller.signal);
      if (!controller.signal.aborted) matches.value = data.products;
    } catch {
      // Pressing Enter runs the same search with an explicit error and retry state.
    }
  }, 180);
  onCleanup(() => {
    window.clearTimeout(timer);
    controller.abort();
  });
});

function typeKeyword(value: string, context?: { e?: Event }) {
  const event = context?.e;
  if (event instanceof MouseEvent || event instanceof KeyboardEvent && event.key === 'Enter') return;
  draft.value.keyword = value;
  draft.value.productId = undefined;
  suggestionsDismissed.value = false;
}
function selectSuggestion(id: string) {
  if (suggestionsDismissed.value) return;
  const product = suggestions.value.find((suggestion) => suggestion.text === id);
  if (!product) return;
  draft.value.keyword = product.name;
  draft.value.productId = product.text;
  submit();
}
function submit() {
  closeSuggestions();
  emit('search', { ...draft.value, keyword: draft.value.keyword.trim() });
}
function clearSearch() {
  draft.value = defaultQuery();
  submit();
}
</script>
