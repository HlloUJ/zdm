<template>
  <div
    ref="region"
    class="ds-catalog-filters t-form zdm-admin-filter-form zdm-standard-query"
    role="search"
    aria-label="待选商品查询"
    @keydown.esc="closeWithEscape"
  >
    <div class="ds-query-row" @scroll.passive="measurePanel">
      <t-radio-group
        class="ds-kind-tabs"
        role="radiogroup"
        aria-label="商品类型"
        name="bundle-catalog-kind"
        theme="button"
        variant="outline"
        :value="filters.kind"
        :options="kindTabs"
        @change="switchKind"
      />
      <t-form-item :label-width="0" role="group" aria-label="商品名称或 ID">
        <ProductAutocomplete
          catalog
          v-model:allow-suggestions="allowSuggestions"
          :keyword="draft.keyword"
          :matches="suggestions"
          :attach="popupHost"
          @input="typeKeyword"
          @choose="chooseSuggestion"
          @enter="closePopups"
        />
      </t-form-item>
      <t-form-item :label-width="0" role="group" aria-label="门店分类">
        <TSelectInput
          class="ds-category-input"
          :value="draft.category?.label ?? ''"
          :disabled="!categoryTypes.length"
          clearable
          :placeholder="controlPlaceholder('门店分类', 'select')"
          :popup-visible="categoryOpen"
          :popup-props="categoryPopup"
          @popup-visible-change="setCategoryOpen"
          @click="setCategoryOpen(true)"
          @keydown.enter.prevent="setCategoryOpen(true)"
          @keydown.down.prevent="setCategoryOpen(true)"
          @clear="chooseCategory(null)"
        >
          <template #suffixIcon><ChevronDownIcon /></template>
          <template #panel>
            <div ref="categoryPanelHost">
              <SelectionCategoryPanel
                :visible="categoryOpen"
                :types="categoryTypes"
                :trees="storeCategoryTrees"
                :selected-category="draft.category"
                :max-width="availablePanelWidth"
                :max-height="panelHeight"
                @choose="chooseCategory"
              />
            </div>
          </template>
        </TSelectInput>
      </t-form-item>
      <t-form-item v-if="showStockFilter" class="ds-stock-field" :label-width="0">
        <t-checkbox v-model="draft.inStockOnly">仅看有货</t-checkbox>
      </t-form-item>
      <div class="ds-query-actions">
        <t-button type="button" :theme="buttonTheme('search')" @click="search">查询</t-button>
        <t-button type="button" :theme="buttonTheme('reset')" @click="reset">重置</t-button>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { SelectInput as TSelectInput, type PopupProps, type RadioValue } from 'tdesign-vue-next';
import { ChevronDownIcon } from 'tdesign-icons-vue-next';
import SelectionCategoryPanel from '@/pages/selection-center/components/SelectionCategoryPanel.vue';
import type { CategoryNode } from '@/services/storeSelectionCenter';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import { kinds, type Product } from '../bundleModel';
import ProductAutocomplete from '../ProductAutocomplete.vue';
import { categoryTypesForKind, defaultCatalogFilters, filterStoreProducts, type CatalogFilters } from './catalogFilters';

const props = defineProps<{
  products: Product[];
  filters: CatalogFilters;
  showStockFilter: boolean;
  storeCategoryTrees: Record<'finished' | 'accessory', CategoryNode[]>;
}>();
const emit = defineEmits<{ search: [filters: CatalogFilters] }>();
const draft = ref(defaultCatalogFilters());
const region = ref<HTMLElement | null>(null);
const popupHost = () => region.value!;
const categoryPanelHost = ref<HTMLElement | null>(null);
const categoryOpen = ref(false);
const allowSuggestions = ref(false);
const availablePanelWidth = ref(0);
const panelHeight = ref(480);
const kindTabs = (['全部', ...kinds] as const).map((value) => ({
  value, label: value === '成品现货' ? '成品' : value,
}));
const categoryTypes = computed(() => categoryTypesForKind(props.filters.kind));
function switchKind(value: RadioValue) {
  const tab = kindTabs.find((item) => item.value === value);
  if (!tab || tab.value === props.filters.kind) return;
  const allowed = categoryTypesForKind(tab.value);
  const compatible = (category: CategoryNode | null) => category && allowed.includes(category.type) ? category : null;
  draft.value.category = compatible(draft.value.category);
  closePopups();
  emit('search', { ...props.filters, kind: tab.value, category: compatible(props.filters.category) });
}
const suggestions = computed(() => {
  if (!draft.value.keyword.trim()) return [];
  return filterStoreProducts(props.products, { ...draft.value, kind: props.filters.kind, productId: undefined });
});
const viewportInset = 12;
const categoryPopup: PopupProps = {
  attach: popupHost,
  trigger: 'hover',
  placement: 'bottom-left',
  delay: [100, 150],
  overlayInnerStyle: { width: 'auto', minWidth: 0, padding: 0, margin: 0 },
  popperOptions: {
    modifiers: [
      { name: 'offset', options: { offset: [0, 4] } },
      { name: 'preventOverflow', options: { boundary: [], rootBoundary: 'viewport', padding: viewportInset, altAxis: true } },
      { name: 'flip', enabled: false },
    ],
  },
};
function measurePanel() {
  if (!categoryOpen.value || !region.value) return;
  const field = region.value.querySelector('.ds-category-input')?.getBoundingClientRect();
  if (!field) return;
  availablePanelWidth.value = Math.max(0, Math.floor(document.documentElement.clientWidth - field.left - viewportInset));
  panelHeight.value = Math.max(0, Math.min(560, window.innerHeight - field.bottom - 24));
}
// 先在可用宽度内排好分类，再按换行后最靠右的按钮收边。
function fitCategoryRows(host: HTMLElement) {
  const panel = host.querySelector<HTMLElement>('.selection-category-panel');
  const content = panel?.querySelector<HTMLElement>('.catalog-hover-content');
  if (!panel || !content) return;
  host.style.removeProperty('--ds-category-content-width');
  const buttons = panel.querySelectorAll('button');
  let previousWidth = Infinity;
  // 收窄到换行临界点时，下一行的按钮可能重排，再取一次实际边界。
  for (let width = panel.offsetWidth; width > 0 && width < previousWidth; width = panel.offsetWidth) {
    const box = panel.getBoundingClientRect();
    if (!box.width) break;
    const scale = box.width / width;
    const gutter = content.offsetWidth - content.clientWidth;
    let right = box.left;
    for (const button of buttons) {
      const end = button.getBoundingClientRect().right;
      right = Math.max(right, end + (content.contains(button) ? gutter * scale : 0));
    }
    const unused = (content.getBoundingClientRect().right - right) / scale;
    const fitted = Math.ceil(width - unused);
    if (fitted >= width - 1) break;
    host.style.setProperty('--ds-category-content-width', fitted + 'px');
    previousWidth = width;
  }
}
watch(
  [categoryOpen, categoryPanelHost, availablePanelWidth],
  ([open, host], _, onCleanup) => {
    if (!open || !host) return;
    const fit = () => fitCategoryRows(host);
    fit();
    const changes = new MutationObserver(fit);
    changes.observe(host, { childList: true, subtree: true, characterData: true });
    onCleanup(() => changes.disconnect());
  },
  { flush: 'post' },
);
onMounted(() => window.addEventListener('resize', measurePanel));
onBeforeUnmount(() => window.removeEventListener('resize', measurePanel));
function setCategoryOpen(open: boolean) {
  categoryOpen.value = open && categoryTypes.value.length > 0;
  if (categoryOpen.value) {
    allowSuggestions.value = false;
    measurePanel();
  }
}
function typeKeyword(value: string) {
  draft.value.keyword = value;
  draft.value.productId = undefined;
}
function chooseSuggestion(product: Product) {
  draft.value.keyword = product.name;
  draft.value.productId = product.id;
  closePopups();
}
function chooseCategory(category: CategoryNode | null) {
  draft.value.category = category;
  closePopups();
}
function closePopups() {
  allowSuggestions.value = false;
  categoryOpen.value = false;
}
function closeWithEscape(event: KeyboardEvent) {
  if (!categoryOpen.value && !(allowSuggestions.value && suggestions.value.length)) return;
  event.stopPropagation();
  closePopups();
}
function search() {
  closePopups();
  emit('search', { ...draft.value, keyword: draft.value.keyword.trim(), kind: props.filters.kind });
}
function reset() {
  draft.value = defaultCatalogFilters();
  search();
}
</script>
<style>
.ds-catalog-filters {
  flex: none;
  min-width: 0;
  margin-bottom: var(--td-comp-margin-l);
  position: relative;
}
.ds-query-row {
  display: grid;
  grid-template-columns: max-content repeat(2, minmax(7rem, 1fr)) max-content max-content;
  align-items: center;
  gap: var(--td-comp-margin-s);
  overflow-x: auto;
}
.ds-kind-tabs,
.ds-stock-field {
  white-space: nowrap;
}
.ds-query-row > .t-form__item {
  min-width: 0;
  margin: 0;
}
.ds-query-row :is(.t-form__controls, .t-form__controls-content) {
  min-width: 0;
}
.ds-query-actions {
  display: flex;
  gap: var(--td-comp-margin-s);
}
.ds-catalog-filters .selection-category-panel {
  max-width: var(--ds-category-content-width, max-content);
}
.ds-catalog-filters .selection-category-panel .catalog-hover-content {
  scrollbar-width: none;
  scrollbar-gutter: auto;
}
.ds-catalog-filters .catalog-hover-content::-webkit-scrollbar {
  display: none;
}
.ds-catalog-filters .selection-category-panel .flat-group-content {
  flex-flow: column nowrap;
}
.ds-catalog-filters .t-form__controls-content > :is(.t-auto-complete, .t-select-input, .t-select__wrap) {
  width: 100%;
  min-width: 0;
}
</style>
