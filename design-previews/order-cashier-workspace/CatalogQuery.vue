<template>
  <form class="catalog-query" role="search" aria-label="待选商品查询" @submit.prevent="submit">
    <div class="catalog-search-row">
      <t-auto-complete
        :value="draft.keyword"
        :options="suggestions"
        :popup-props="suggestionPopup"
        :filterable="false"
        :autofocus="autofocus"
        :placeholder="controlPlaceholder('商品名称/ID')"
        :input-props="{ autocomplete: 'off', ariaLabel: '商品名称/ID' }"
        data-query-search-scope="商品名称/ID"
        size="large"
        clearable
        @focus="suggestionsDismissed = false"
        @change="typeKeyword"
        @select="selectSuggestion"
        @clear="clearSearch"
      >
        <template #prefix-icon><SearchIcon /></template>
        <template #option="{ option }"><span class="query-option-id">{{ option.text }}</span> {{ option.name }}</template>
      </t-auto-complete>
      <t-button type="submit" size="large" theme="default" variant="base">查询</t-button>
    </div>

    <div class="catalog-browse-row">
      <t-radio-group
        class="catalog-query__tabs ds-kind-tabs"
        theme="button"
        variant="default-filled"
        :value="view === 'browse' ? kind : ''"
        :options="kinds.map((value) => ({ value, label: value }))"
        aria-label="浏览补选商品类型"
        @change="switchKind"
      />
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { SearchIcon } from 'tdesign-icons-vue-next';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import {
  defaultQuery, filterCatalog, kinds, productsById,
  type CatalogKind, type CatalogView, type Query,
} from './model';

const props = defineProps<{
  query: Query;
  view: CatalogView;
  kind: CatalogKind;
  autofocus: boolean;
}>();
const emit = defineEmits<{
  search: [query: Query];
  browse: [kind: CatalogKind];
}>();

const draft = ref({ ...props.query });
const suggestionsDismissed = ref(true);
const suggestions = computed(() => draft.value.keyword.trim() && !draft.value.productId
  ? filterCatalog('全部', draft.value).map((product) => ({ text: product.id, name: product.name }))
  : []
);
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
defineExpose({ closeSuggestions });

function typeKeyword(value: string, context?: { e?: Event }) {
  if (value && suggestions.value.some((suggestion) => suggestion.text === value)
    && (context?.e instanceof MouseEvent || context?.e instanceof KeyboardEvent && context.e.key === 'Enter')) return;
  draft.value.keyword = value;
  draft.value.productId = undefined;
  suggestionsDismissed.value = false;
}
function selectSuggestion(id: string) {
  const product = productsById.get(id);
  if (!product || suggestionsDismissed.value) return;
  draft.value.keyword = product.name;
  draft.value.productId = product.id;
  submit();
}
function switchKind(kind: CatalogKind) {
  closeSuggestions();
  draft.value = defaultQuery();
  emit('browse', kind);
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
