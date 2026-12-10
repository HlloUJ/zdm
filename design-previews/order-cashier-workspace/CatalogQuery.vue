<template>
  <form
    class="catalog-query"
    :class="{ 'catalog-query--bundle': bundleLayout }"
    role="search"
    aria-label="待选商品查询"
    @submit.prevent="submit"
  >
    <t-radio-group
      class="catalog-query__tabs"
      theme="button"
      variant="outline"
      :value="kind"
      :options="kinds.map((value) => ({ value, label: value }))"
      aria-label="商品类型"
      @change="switchKind"
    />
    <div class="catalog-query__fields">
      <t-auto-complete
        :value="draft.keyword"
        :options="suggestions"
        :filterable="false"
        :placeholder="controlPlaceholder('商品名称/ID')"
        :input-props="{ autocomplete: 'off', ariaLabel: '商品名称/ID' }"
        data-query-search-scope="商品名称/ID"
        clearable
        @change="typeKeyword"
        @select="selectSuggestion"
      >
        <template v-if="!bundleLayout" #prefix-icon><SearchIcon /></template>
        <template #option="{ option }"><span class="query-option-id">{{ option.text }}</span> {{ option.name }}</template>
      </t-auto-complete>

      <t-tree-select
        v-model="draft.category"
        :data="categoryChoices(kind)"
        :disabled="categoryChoices(kind).length === 0"
        :placeholder="controlPlaceholder('门店分类', 'select')"
        :tree-props="{ expandAll: true }"
        aria-label="门店分类"
        clearable
      />
      <t-checkbox v-if="!bundleLayout" v-model="draft.inStockOnly">仅看有货</t-checkbox>
      <div class="catalog-query__actions">
        <t-button type="submit" :theme="buttonTheme('search')">查询</t-button>
        <t-button type="button" :theme="buttonTheme('reset')" @click="reset">重置</t-button>
      </div>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { SearchIcon } from 'tdesign-icons-vue-next';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import { categoryChoices, categoryExists, defaultQuery, filterCatalog, kinds, productsById, type CatalogKind, type Query } from './model';

const props = defineProps<{ kind: CatalogKind; query: Query; bundleLayout?: boolean }>();
const emit = defineEmits<{ query: [value: Query]; kind: [value: CatalogKind] }>();
const draft = ref({ ...props.query });
const suggestions = computed(() => draft.value.keyword.trim() && !draft.value.productId
  ? filterCatalog(props.kind, draft.value).map((product) => ({ text: product.id, name: product.name }))
  : []
);

function typeKeyword(value: string, context?: { e?: Event }) {
  if (value && suggestions.value.some((suggestion) => suggestion.text === value)
    && (context?.e instanceof MouseEvent || context?.e instanceof KeyboardEvent && context.e.key === 'Enter')) return;
  draft.value.keyword = value;
  draft.value.productId = undefined;
}
function selectSuggestion(id: string) {
  const product = productsById.get(id);
  if (!product) return;
  draft.value.keyword = product.name;
  draft.value.productId = product.id;
}
function switchKind(value: CatalogKind) {
  if (draft.value.category && !categoryExists(value, draft.value.category)) draft.value.category = '';
  emit('kind', value);
}
function submit() {
  emit('query', { ...draft.value, keyword: draft.value.keyword.trim() });
}
function reset() {
  draft.value = defaultQuery();
  submit();
}
</script>
