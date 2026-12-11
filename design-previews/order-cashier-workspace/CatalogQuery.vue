<template>
  <form class="catalog-query" role="search" aria-label="待选商品查询" @submit.prevent="submit">
    <t-auto-complete
      :value="draft.keyword"
      :options="suggestions"
      :popup-props="suggestionPopup"
      :filterable="false"
      :autofocus="autofocus"
      :placeholder="controlPlaceholder(searchScope)"
      :input-props="{ autocomplete: 'off', ariaLabel: searchScope }"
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
          <span class="bo-meta catalog-query-option__id">{{ option.text }}</span>
        </div>
      </template>
    </t-auto-complete>
    <t-button type="submit" size="large" theme="default" variant="base">查询</t-button>
  </form>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { SearchIcon } from 'tdesign-icons-vue-next';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import ProductPicture from './ProductPicture.vue';
import { defaultQuery, filterCatalog, productsById, type Query } from './model';

const searchScope = '商品名称/ID/服务';
const props = defineProps<{
  query: Query;
  autofocus: boolean;
}>();
const emit = defineEmits<{
  search: [query: Query];
}>();

const draft = ref({ ...props.query });
const suggestionsDismissed = ref(true);
const suggestions = computed(() => draft.value.keyword.trim() && !draft.value.productId
  ? filterCatalog(draft.value).map(({ id, name, picture, kind }) => ({ text: id, name, picture, kind }))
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
function submit() {
  closeSuggestions();
  emit('search', { ...draft.value, keyword: draft.value.keyword.trim() });
}
function clearSearch() {
  draft.value = defaultQuery();
  submit();
}
</script>
