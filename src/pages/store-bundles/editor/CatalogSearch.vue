<template>
  <div
    ref="region"
    class="ds-catalog-filters t-form zdm-admin-filter-form zdm-standard-query"
    role="search"
    aria-label="待选商品查询"
    @keydown.esc="closeWithEscape"
  >
    <div class="ds-query-row">
      <div class="ds-query-fields">
        <t-form-item :label-width="0" role="group" aria-label="商品名称或 ID">
          <ProductAutocomplete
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
        <t-form-item class="ds-type-field" :label-width="0" role="group" aria-label="商品类型">
          <t-select
            class="ds-type-input"
            :value="draft.types"
            v-model:popup-visible="typesOpen"
            multiple
            clearable
            :options="typeOptions"
            :min-collapsed-num="1"
            :popup-props="{ attach: popupHost }"
            :placeholder="controlPlaceholder('成品/配件/服务', 'select')"
            @change="setTypes"
          >
            <template #panelTopContent>
              <div
                v-if="draft.types.length"
                class="ds-selected-types"
                aria-label="已选商品类型"
                @mousedown.prevent
                @click.stop
              >
                <t-tag
                  v-for="type in draft.types"
                  :key="type"
                  closable
                  @close="setTypes(draft.types.filter((value) => value !== type))"
                >
                  {{ type }}
                </t-tag>
              </div>
            </template>
          </t-select>
        </t-form-item>
        <t-form-item class="ds-stock-field" :label-width="0">
          <t-checkbox v-model="draft.inStockOnly">仅看有货</t-checkbox>
        </t-form-item>
      </div>
      <div class="ds-query-actions">
        <t-button type="button" :theme="buttonTheme('search')" @click="search">查询</t-button>
        <t-button type="button" :theme="buttonTheme('reset')" @click="reset">重置</t-button>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { SelectInput as TSelectInput, type PopupProps, type SelectValue } from 'tdesign-vue-next';
import { ChevronDownIcon } from 'tdesign-icons-vue-next';
import SelectionCategoryPanel from '@/pages/selection-center/components/SelectionCategoryPanel.vue';
import type { CategoryNode } from '@/services/storeSelectionCenter';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import { kinds, type Product } from '../bundleModel';
import ProductAutocomplete from '../ProductAutocomplete.vue';
import { defaultCatalogFilters, filterStoreProducts, type CatalogFilters } from './catalogFilters';

const props = defineProps<{
  products: Product[];
  storeCategoryTrees: Record<'finished' | 'accessory', CategoryNode[]>;
}>();
const emit = defineEmits<{ search: [filters: CatalogFilters] }>();
const draft = ref(defaultCatalogFilters());
const region = ref<HTMLElement | null>(null);
const popupHost = () => region.value!;
const categoryPanelHost = ref<HTMLElement | null>(null);
const categoryOpen = ref(false);
const typesOpen = ref(false);
const allowSuggestions = ref(false);
const availablePanelWidth = ref(0);
const panelHeight = ref(480);
const typeOptions = kinds.map((value) => ({ label: value, value }));
const suggestions = computed(() => {
  if (!draft.value.keyword.trim()) return [];
  return filterStoreProducts(props.products, { ...draft.value, productId: undefined });
});
const categoryPopup: PopupProps = {
  attach: popupHost,
  trigger: 'hover',
  placement: 'bottom-left',
  delay: [100, 150],
  overlayInnerStyle: { width: 'auto', minWidth: 0, padding: 0, margin: 0 },
  popperOptions: {
    modifiers: [
      { name: 'offset', options: { offset: [0, 4] } },
      { name: 'preventOverflow', options: { padding: 12, altAxis: true } },
      { name: 'flip', enabled: false },
    ],
  },
};
function measurePanel() {
  if (!categoryOpen.value || !region.value) return;
  const field = region.value.querySelector('.ds-category-input')?.getBoundingClientRect();
  if (!field) return;
  const available = region.value.getBoundingClientRect().right - field.left;
  availablePanelWidth.value = Math.max(0, Math.min(available, window.innerWidth - field.left - 12));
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
  categoryOpen.value = open;
  if (categoryOpen.value) {
    allowSuggestions.value = false;
    typesOpen.value = false;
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
function setTypes(value: SelectValue) {
  draft.value.types = Array.isArray(value) ? kinds.filter((type) => value.includes(type)) : [];
}
function closePopups() {
  allowSuggestions.value = false;
  categoryOpen.value = false;
  typesOpen.value = false;
}
function closeWithEscape(event: KeyboardEvent) {
  if (!categoryOpen.value && !typesOpen.value && !(allowSuggestions.value && suggestions.value.length)) return;
  event.stopPropagation();
  closePopups();
}
function search() {
  closePopups();
  emit('search', { ...draft.value, keyword: draft.value.keyword.trim(), types: [...draft.value.types] });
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
.ds-query-row,
.ds-query-fields,
.ds-query-actions {
  display: flex;
  align-items: center;
}
.ds-query-row,
.ds-query-fields {
  flex-wrap: wrap;
  gap: var(--td-comp-margin-s) var(--td-comp-margin-m);
}
.ds-query-fields {
  flex: 1 1 28rem;
  min-width: 0;
}
.ds-query-fields > .t-form__item {
  flex: 1 1 6rem;
  min-width: 0;
  max-width: 14rem;
  margin: 0;
}
.ds-query-fields > .ds-type-field {
  flex-basis: 8rem;
  max-width: 15rem;
}
.ds-query-fields > .ds-stock-field {
  flex: 0 0 auto;
  white-space: nowrap;
}
.ds-query-fields :is(.t-form__controls, .t-form__controls-content) {
  min-width: 0;
}
.ds-query-actions {
  flex: none;
  gap: var(--td-comp-margin-s);
  margin-inline-start: auto;
}
.ds-catalog-filters .selection-category-panel {
  max-width: var(--ds-category-content-width, max-content);
}
.ds-catalog-filters .selection-category-panel .flat-group-content {
  flex-flow: column nowrap;
}
.ds-catalog-filters .t-form__controls-content > :is(.t-auto-complete, .t-select-input, .t-select__wrap) {
  width: 100%;
  min-width: 0;
}
.ds-selected-types {
  display: flex;
  flex-wrap: wrap;
  gap: var(--td-comp-margin-xs);
  padding: var(--td-comp-paddingTB-s) var(--td-comp-paddingLR-s);
}
</style>
