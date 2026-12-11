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
      >
        <template #prefix-icon><SearchIcon /></template>
        <template #option="{ option }"><span class="query-option-id">{{ option.text }}</span> {{ option.name }}</template>
      </t-auto-complete>
      <div class="ds-query-actions">
        <t-button type="submit" size="large" :theme="buttonTheme('search')" variant="outline">查询</t-button>
        <t-button type="button" size="large" :theme="buttonTheme('reset')" variant="text" @click="reset">重置</t-button>
      </div>
    </div>

    <div class="ds-query-row catalog-browse-row">
      <span class="catalog-browse-label">浏览补选</span>
      <t-radio-group
        class="catalog-query__tabs ds-kind-tabs"
        theme="button"
        variant="default-filled"
        :value="view === 'browse' ? kind : ''"
        :options="kinds.map((value) => ({ value, label: value }))"
        aria-label="浏览补选商品类型"
        @change="switchKind"
      />
      <t-tree-select
        :value="view === 'browse' ? category : ''"
        v-model:popup-visible="categoryOpen"
        :data="categoryChoices(categoryKind)"
        :disabled="categoryChoices(categoryKind).length === 0"
        :placeholder="controlPlaceholder('门店分类', 'select')"
        :tree-props="{ expandAll: true }"
        aria-label="门店分类"
        clearable
        @change="changeCategory"
      />
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { SearchIcon } from 'tdesign-icons-vue-next';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import {
  categoryChoices, categoryExists, defaultQuery, filterCatalog, kinds, productsById,
  type CatalogKind, type CatalogView, type Query,
} from './model';

const props = defineProps<{
  query: Query;
  view: CatalogView;
  kind: CatalogKind;
  category: string;
  autofocus: boolean;
}>();
const emit = defineEmits<{
  search: [query: Query];
  browse: [kind: CatalogKind, category: string];
}>();

const draft = ref({ ...props.query });
const suggestionsDismissed = ref(true);
const categoryOpen = ref(false);
const categoryKind = computed(() => props.view === 'browse' ? props.kind : '全部');
const suggestions = computed(() => draft.value.keyword.trim() && !draft.value.productId
  ? filterCatalog('全部', { ...draft.value, category: '' }).map((product) => ({ text: product.id, name: product.name }))
  : []
);
const suggestionPopup = computed(() => ({
  overlayClassName: 'cashier-query-suggestions',
  ...(suggestionsDismissed.value || !suggestions.value.length ? { visible: false } : {}),
}));

function closePopups() {
  const openSuggestions = !suggestionsDismissed.value && suggestions.value.length > 0
    && Boolean(document.querySelector('.cashier-query-suggestions')?.getClientRects().length);
  const wasOpen = categoryOpen.value || openSuggestions;
  categoryOpen.value = false;
  suggestionsDismissed.value = true;
  return wasOpen;
}
defineExpose({ closePopups });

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
function browse(kind: CatalogKind, category: string) {
  closePopups();
  draft.value = defaultQuery();
  emit('browse', kind, category);
}
function switchKind(kind: CatalogKind) {
  browse(kind, categoryExists(kind, props.category) ? props.category : '');
}
function changeCategory(category: string | undefined) {
  browse(categoryKind.value, category ?? '');
}
function submit() {
  closePopups();
  emit('search', { ...draft.value, keyword: draft.value.keyword.trim() });
}
function reset() {
  draft.value = defaultQuery();
  submit();
}
</script>
