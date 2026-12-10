<template>
  <form class="catalog-query" role="search" aria-label="待选商品查询" @submit.prevent="submit">
    <div class="ds-query-row">
      <t-radio-group
        class="catalog-query__tabs ds-kind-tabs"
        theme="button"
        variant="outline"
        :value="kind"
        :options="kinds.map((value) => ({ value, label: value }))"
        aria-label="商品类型"
        @change="switchKind"
      />
      <t-auto-complete
        :value="draft.keyword"
        :options="suggestions"
        :popup-props="suggestionPopup"
        :filterable="false"
        :placeholder="controlPlaceholder('商品名称/ID')"
        :input-props="{ autocomplete: 'off', ariaLabel: '商品名称/ID' }"
        data-query-search-scope="商品名称/ID"
        clearable
        @focus="suggestionsDismissed = false"
        @change="typeKeyword"
        @select="selectSuggestion"
      >
        <template #option="{ option }"><span class="query-option-id">{{ option.text }}</span> {{ option.name }}</template>
      </t-auto-complete>
      <t-tree-select
        v-model="draft.category"
        v-model:popup-visible="categoryOpen"
        :data="categoryChoices(kind)"
        :disabled="categoryChoices(kind).length === 0"
        :placeholder="controlPlaceholder('门店分类', 'select')"
        :tree-props="{ expandAll: true }"
        aria-label="门店分类"
        clearable
      />
      <div class="ds-query-actions">
        <t-button type="submit" :theme="buttonTheme('search')">查询</t-button>
        <t-button type="button" :theme="buttonTheme('reset')" @click="reset">重置</t-button>
      </div>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import { categoryChoices, categoryExists, defaultQuery, filterCatalog, kinds, productsById, type CatalogKind, type Query } from './model';

const props = defineProps<{ kind: CatalogKind; query: Query }>();
const emit = defineEmits<{ query: [value: Query]; kind: [value: CatalogKind] }>();
const draft = ref({ ...props.query });
const suggestionsDismissed = ref(false);
const categoryOpen = ref(false);
const suggestions = computed(() => draft.value.keyword.trim() && !draft.value.productId
  ? filterCatalog(props.kind, draft.value).map((product) => ({ text: product.id, name: product.name }))
  : []
);
const suggestionPopup = computed(() => ({
  overlayClassName: 'cashier-query-suggestions',
  ...(suggestionsDismissed.value ? { visible: false } : {}),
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
  suggestionsDismissed.value = true;
  draft.value.keyword = product.name;
  draft.value.productId = product.id;
}
function switchKind(value: CatalogKind) {
  if (draft.value.category && !categoryExists(value, draft.value.category)) draft.value.category = '';
  closePopups();
  emit('kind', value);
}
function submit() {
  closePopups();
  emit('query', { ...draft.value, keyword: draft.value.keyword.trim() });
}
function reset() {
  draft.value = defaultQuery();
  submit();
}
</script>
