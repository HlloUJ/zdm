<template>
  <div ref="formAnchorSlot" :style="{ height: `${formAnchorHeight}px` }">
    <AdminSectionCard class="form-anchor-card" :style="formAnchorStyle">
      <nav ref="formAnchorNav" class="form-anchor-nav" aria-label="商品信息分区导航">
        <t-space size="large">
          <t-link
            v-for="section in formSections"
            :key="section.key"
            hover="color"
            data-button-control="section-navigation"
            :href="`#store-finished-product-${section.key}`"
            :theme="activeFormSection === section.key ? 'primary' : 'default'"
            :aria-current="activeFormSection === section.key ? 'location' : undefined"
            @click.prevent="scrollToFormSection(section.key)"
            >{{ section.label }}</t-link
          >
        </t-space>
      </nav>
    </AdminSectionCard>
  </div>
  <section ref="productFormRoot" class="form-shell">
    <AdminSectionCard class="form-heading-card" aria-label="编辑商品信息">
      <div class="form-title-row">
        <div>
          <h1>编辑商品</h1>
          <div class="selected-category">平台分类：{{ product.categoryName || '—' }}</div>
        </div>
        <t-button :theme="buttonTheme('back')" variant="base" :disabled="saving" @click="emit('cancel')"
          ><template #icon><t-icon name="rollback" /></template>返回列表</t-button
        >
      </div>
    </AdminSectionCard>
    <div ref="readonlyFields" class="readonly-product-fields">
      <StoreProductDetail :product="product" :removed-specs="visibleRemovedSpecs" editor-layout>
        <template #basic-extra>
          <t-form ref="formRef" class="supplier-form" :data="form" :rules="rules" label-width="100px" colon>
            <t-form-item label="门店分类" name="categoryId" v-bind="serverFeedback.field('storeCategoryId')"
              ><t-cascader
                v-model="form.categoryId"
                :options="categoryOptions"
                trigger="hover"
                clearable
                placeholder="请选择门店分类"
                @change="changeCategory"
            /></t-form-item>
          </t-form>
        </template>
        <template #sales="{ rows, columns, span }">
          <AdminSectionCard id="store-finished-product-sales" class="form-section" aria-label="销售信息">
            <h2 class="form-section-title">销售信息</h2>
            <t-form :data="form" label-width="100px" colon>
              <t-form-item label="销售规格">
                <div class="spec-table-block">
                  <t-table
                    row-key="key"
                    class="inline-removed-spec-table"
                    :data="storeSalesSpecRows(rows)"
                    :columns="withSpecEditorCellStyles(editorColumns(columns), storeSalesSpecRows(rows), span)"
                    :row-class-name="removedSpecRowClass"
                    :row-attributes="removedSpecRowAttributes"
                    :rowspan-and-colspan="span"
                    table-content-width="max-content"
                    bordered
                    hover
                    table-layout="auto"
                  >
                    <template #label="{ row }">
                      <div class="spec-name-cell spec-value-inline">
                        <SpecThumbnail :image="row.specImage" field="specText" :label="row.label" />
                        <span>{{ row.label || '—' }}</span>
                      </div>
                      <div class="spec-removed-label" v-if="row.removedSpec?.handled">
                        <t-tag theme="danger" variant="light" size="small">已删除</t-tag>
                      </div>
                      <t-tag v-else-if="pendingPrices.has(row.skuId)" theme="primary" variant="light" size="small">供应链新增</t-tag>
                    </template>
                    <template v-for="key in ['cost', 'guide']" :key="key" #[key]="{ row }">
                      <span>{{ readonlyPrice(row[key]) }}</span>
                      <InlineRemovedSpecAction
                        v-if="key === 'cost' && row.removedSpec && !row.removedSpec.handled"
                        :disabled="saving"
                        :message="removedSpecMessage(row.removedSpec)"
                        @remove="stageRemoval(row.skuId)"
                      />
                    </template>
                    <template #stock="{ row }"
                      ><span>{{ (row.removedSpec ? row.removedSpec.snapshot?.variant?.stock : row.stock) ?? '-' }}</span></template
                    >
                    <template
                      v-for="column in columns.filter(
                        (item) => !['label', 'cost', 'guide', 'sale', 'stock'].includes(String(item.colKey)),
                      )"
                      :key="column.colKey"
                      #[String(column.colKey)]="{ row }"
                    >
                      <div class="spec-name-cell spec-value-inline">
                        <SpecThumbnail :image="row.specImage" :field="String(column.colKey)" :label="row[String(column.colKey)]" />
                        <span class="readonly-spec-value">{{ row[String(column.colKey)] || '-' }}</span>
                      </div>
                      <div class="spec-removed-label" v-if="row.removedSpec?.handled && column.colKey === lastSpecDimensionKey">
                        <t-tag theme="danger" variant="light" size="small">已删除</t-tag>
                      </div>
                      <div v-else-if="column.colKey === lastSpecDimensionKey && pendingPrices.has(row.skuId)">
                        <t-tag theme="primary" variant="light" size="small">供应链新增</t-tag>
                      </div>
                    </template>
                    <template #sale="{ row }">
                      <div v-if="row.removedSpec && (row.removedSpec.handled || !drafts[row.skuId])" class="removed-spec-price">
                        <span>{{ historicalSpecCoefficient(row.removedSpec.snapshot?.variant?.saleCoefficient, row.removedSpec) }}</span>
                        <span>{{ historicalSpecPrice(row.removedSpec.snapshot?.variant?.salePrice, row.removedSpec) }}</span>
                      </div>
                      <div v-else class="price-pair with-source">
                        <SpecPriceInput
                          v-if="drafts[row.skuId]"
                          v-model="drafts[row.skuId].coefficient"
                          :server-error="serverFeedback.field(`skus.${row.skuId}.saleCoefficient`).tips"
                          class="store-sale-coefficient-input"
                          placeholder="系数"
                          label="系数"
                          :submitted="submitted"
                          :optional="canLeaveBlank(sku(row.skuId), 'saleCoefficient')"
                          @change="editDraftCoefficient(drafts[row.skuId], $event, sku(row.skuId).costPrice)"
                        />
                        <SpecPriceInput
                          v-if="drafts[row.skuId]"
                          v-model="drafts[row.skuId].price"
                          :server-error="serverFeedback.field(`skus.${row.skuId}.salePrice`).tips"
                          class="decimal-input store-sale-price-input"
                          label="商品售价"
                          placeholder="售价"
                          :submitted="submitted"
                          :optional="canLeaveBlank(sku(row.skuId), 'salePrice')"
                          @change="editDraftPrice(drafts[row.skuId], $event, sku(row.skuId).costPrice)"
                        />
                        <PriceSourceToggle
                          v-if="drafts[row.skuId]"
                          :source="drafts[row.skuId].mode"
                          :available="canFollow(row.skuId)"
                          :readonly="drafts[row.skuId].mode === 'manual' && !canFollow(row.skuId)"
                          @toggle="toggleSource(row.skuId)"
                        />
                      </div>
                    </template>
                  </t-table>
                  <span v-if="!product.skus.length">暂无有效规格</span>
                  <div class="spec-table-actions">
                    <t-button
                      :theme="buttonTheme('batch-fill')"
                      variant="outline"
                      :disabled="saving || !ready"
                      @click="openBatchSalePrice"
                    >
                      <template #icon><t-icon name="edit" /></template>批量填写
                    </t-button>
                  </div>
                </div>
              </t-form-item>
              <t-form-item label="总库存"
                ><t-input-number :model-value="product.totalStock" theme="normal" :min="0" disabled
              /></t-form-item>
            </t-form>
          </AdminSectionCard>
        </template>
      </StoreProductDetail>
    </div>
    <AdminSectionCard class="form-submit-bar">
      <t-button data-loading-button :theme="buttonTheme('submit')" :disabled="saving || (!selectedLeaf && !removalOnly)" :loading="saveIndicator" @click="save()"
        ><template #icon><t-icon name="check" /></template>{{ formConfirmationText('edit') }}</t-button
      >
      <t-button :theme="buttonTheme('cancel')" variant="base" :disabled="saving" @click="emit('cancel')">取消</t-button>
    </AdminSectionCard>
  </section>
  <t-drawer
    v-model:visible="batchVisible"
    header="批量填写商品规格售价"
    placement="right"
    size="min(1180px, 100%)"
    lazy
    destroy-on-close
  >
    <div ref="batchFormRoot" class="batch-fill-panel batch-fill-panel--store">
      <t-card title="选择批量范围">
        <template #actions>
          <t-typography-text theme="secondary">未选择属性值时默认填充全部规格</t-typography-text>
        </template>
        <div class="batch-filter-list">
          <div v-for="filter in batchOptions" :key="filter.key" class="batch-filter-row">
            <t-typography-text class="batch-filter-label" strong>{{ filter.label }}</t-typography-text>
            <div class="batch-filter-values">
              <t-check-tag
                :checked="!batchFilters[filter.key]?.length"
                size="small"
                :checked-props="{ theme: 'primary', variant: 'light-outline' }"
                :unchecked-props="{ variant: 'outline' }"
                @change="batchFilters[filter.key] = []"
                >全部</t-check-tag
              >
              <t-check-tag
                v-for="value in filter.values"
                :key="value"
                :checked="Boolean(batchFilters[filter.key]?.includes(value))"
                size="small"
                :checked-props="{ theme: 'primary', variant: 'light-outline' }"
                :unchecked-props="{ variant: 'outline' }"
                @change="toggleBatchValue(filter.key, value)"
                >{{ value }}</t-check-tag
              >
            </div>
          </div>
        </div>
        <t-typography-text class="batch-match-tip" theme="secondary">
          当前将批量填充 {{ batchSkus.length }} 条规格
        </t-typography-text>
      </t-card>
      <t-card title="填写字段">
        <template #actions>
          <t-typography-text theme="secondary">留空的字段不会覆盖原规格数据</t-typography-text>
        </template>
        <t-form :data="{ price: batchPrice }" label-align="top">
          <div class="batch-field-grid">
            <t-form-item label="商品售价">
              <SpecPriceInput
                v-model="batchPrice"
                form-layout
                label="商品售价"
                placeholder="请输入商品售价"
                optional
                :submitted="batchSubmitted"
              />
            </t-form-item>
          </div>
        </t-form>
      </t-card>
    </div>
    <template #footer>
      <t-space size="small">
        <t-button :theme="buttonTheme('save')" @click="applyBatchSalePrice">
          <template #icon><t-icon name="save" /></template>{{ formConfirmationText('edit') }}
        </t-button>
        <t-button :theme="buttonTheme('cancel')" @click="batchVisible = false">取消</t-button>
      </t-space>
    </template>
  </t-drawer>
</template>
<script setup lang="ts">
import SpecThumbnail from '../shared/SpecThumbnail.vue';
import { useBoundServerFields } from '@/utils/serverFieldValidation';
import { useDelayedLoading } from '@/composables/useDelayedLoading';
import { useOperationPreflight } from '@/composables/useOperationPreflight';
import { useCommodityModule } from '@/composables/useCommodityModule';
const commodity = useCommodityModule();

import { formConfirmationText } from '@/components/foundation/actions/confirmation';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { rejectFormSubmission } from '@/utils/submitValidation';
import { computed, onMounted, reactive, ref, watch, h } from 'vue';
import type { FormInstanceFunctions, PrimaryTableCol, TableRowData } from 'tdesign-vue-next';
import { AdminSectionCard, adminFeedback, getSafeErrorMessage } from '@/components/foundation';
import {
  type StoreFinishedProduct,
  type StoreFinishedEditCategory,
  type StoreSkuPrice,
} from '@/services/storeFinishedStock';
const { listStoreFinishedEditCategories, saveStoreFinishedEdit } = commodity.store;
import StoreProductDetail from '../shared/StoreFinishedStockDetailAdapter.vue';
import InlineRemovedSpecAction from '../shared/InlineRemovedSpecAction.vue';
import {
  dimensionsWithRemovedSpecs,
  historicalSpecCoefficient,
  historicalSpecPrice,
  removedSpecRowAttributes,
  removedSpecRowClass,
  removedSpecMessage,
  withSpecEditorCellStyles,
  useRemovedSpecDraft,
} from '../shared/inlineRemovedSpecs';
import SpecPriceInput from '../management/components/SpecPriceInput.vue';
import { storeCategoryTree } from './storeCategoryTree';
import PriceSourceToggle from '../management/components/PriceSourceToggle.vue';
import { isValidSpecPriceNumber } from '../management/priceValidation';
import {
  calculateSalePrice,
  changeDraftCategory,
  carriesPrice,
  createSalePriceDraft,
  editDraftPrice,
  editDraftCoefficient,
} from './salePriceDraft';
const props = defineProps<{ product: StoreFinishedProduct }>();
const emit = defineEmits<{ saved: [product: StoreFinishedProduct]; cancel: [] }>();
const formAnchorSlot = ref<HTMLElement>();
const formAnchorNav = ref<HTMLElement>();
const readonlyFields = ref<HTMLElement>();
const formAnchorHeight = ref(72);
const formAnchorStyle = ref({ left: '0px', width: '0px', top: '64px' });
const activeFormSection = ref('description');
const formSections = [
  { key: 'description', label: '图文描述' },
  { key: 'base', label: '基础信息' },
  { key: 'sales', label: '销售信息' },
];
function updateFormAnchorPosition() {
  const slot = formAnchorSlot.value;
  if (!slot) return;
  const rect = slot.getBoundingClientRect();
  const top = Math.max(0, document.querySelector('.top-nav')?.getBoundingClientRect().bottom ?? 0);
  formAnchorStyle.value = { left: `${rect.left}px`, width: `${rect.width}px`, top: `${top}px` };
  formAnchorHeight.value = formAnchorNav.value?.parentElement?.getBoundingClientRect().height ?? 72;
}
watch(
  formAnchorSlot,
  (slot, _previous, onCleanup) => {
    if (!slot) return;
    const observer = new ResizeObserver(updateFormAnchorPosition);
    observer.observe(slot);
    if (formAnchorNav.value?.parentElement) observer.observe(formAnchorNav.value.parentElement);
    window.addEventListener('scroll', updateFormAnchorPosition, { passive: true });
    window.addEventListener('resize', updateFormAnchorPosition);
    updateFormAnchorPosition();
    onCleanup(() => {
      observer.disconnect();
      window.removeEventListener('scroll', updateFormAnchorPosition);
      window.removeEventListener('resize', updateFormAnchorPosition);
    });
  },
  { flush: 'post' },
);
function scrollToFormSection(key: string) {
  const section =
    key === 'sales'
      ? document.getElementById('store-finished-product-sales')
      : readonlyFields.value?.querySelector(`[data-product-section="${key}"]`);
  if (!section) return;
  activeFormSection.value = key;
  updateFormAnchorPosition();
  const offset = Number.parseFloat(formAnchorStyle.value.top) + formAnchorHeight.value + 16;
  window.scrollTo({
    top: Math.max(0, window.scrollY + section.getBoundingClientRect().top - offset),
    behavior: 'smooth',
  });
}
const pendingPrices = computed(() => new Set(props.product.specChanges?.filter(task => task.state === 'pricing').map(task => task.skuId)));
const { visibleRemovedSpecs, removedSkuIds, stageRemoval, resetRemovedSpecs } = useRemovedSpecDraft(() => ({ id: props.product.productId, specChanges: props.product.specChanges }));
const lastSpecDimensionKey = computed(() =>
  dimensionsWithRemovedSpecs(props.product.specDimensions, visibleRemovedSpecs.value).at(-1)?.key,
);
const removedSpecsBySku = computed(() => new Map(visibleRemovedSpecs.value.map((task) => [task.skuId, task])));
function storeSalesSpecRows(rows: TableRowData[]) {
  return rows.map((row) => {
    const removedSpec = removedSpecsBySku.value.get(row.skuId);
    return removedSpec ? { ...row, removedSpec } : row;
  });
}
function editorColumns(columns: PrimaryTableCol[]): PrimaryTableCol[] {
  return columns.map(({ width: _width, minWidth: _minWidth, ...column }) => {
    if (column.colKey === 'sale')
      return {
        ...column,
        title: () =>
          h('span', [
            h('span', { class: 'spec-required-star', style: { color: 'var(--td-error-color)' } }, '*'),
            '商品售价',
          ]),
      };
    // TDesign treats a string title matching a cell slot as a header slot, which has no row.
    const title = column.colKey === 'stock' ? '数量' : column.title;
    return typeof title === 'string' ? { ...column, title: () => title } : column;
  });
}
const readonlyPrice = (value: number | string | null | undefined) => {
  if (value == null || (typeof value === 'string' && value.trim() === '')) return '-';
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toFixed(2) : '-';
};
const productFormRoot = ref<HTMLElement>();
const formRef = ref<FormInstanceFunctions>();
const form = reactive<{ categoryId?: number }>({ categoryId: props.product.storeCategoryId ?? undefined });
const rules = { categoryId: [{ required: true, message: '请选择门店分类', type: 'error' as const }] };
const categories = ref<StoreFinishedEditCategory[]>([]);
const unpricedPending = new Set(props.product.skus
  .filter((item) => pendingPrices.value.has(item.skuId) && item.salePrice == null && item.saleCoefficient == null)
  .map((item) => item.skuId));
const archivedSkus = (props.product.specChanges ?? []).flatMap((task): StoreSkuPrice[] => {
  const snapshot = task.snapshot;
  const variant = snapshot?.variant;
  if (task.state !== 'removed' || task.handled || !variant) return [];
  return [{
    skuId: task.skuId,
    label: variant.variantLabel,
    stock: variant.stock ?? 0,
    costPrice: snapshot?.tiers?.[0]?.price ?? null,
    guidePrice: snapshot?.guide?.price ?? null,
    salePrice: variant.salePrice ?? null,
    saleCoefficient: variant.saleCoefficient ?? null,
    priceMode: variant.priceMode ?? 'manual',
    displayMode: variant.displayMode,
    salesAttributes: variant.salesAttributes,
  }];
});
const archivedIds = new Set(archivedSkus.map((item) => item.skuId));
const pricingSkus = computed(() => [
  ...props.product.skus,
  ...archivedSkus.filter((item) => !removedSkuIds.value.includes(item.skuId)),
]);
const draftCoefficient = props.product.storeCategoryId == null ? null : props.product.categoryCoefficient ?? null;
const drafts = reactive(Object.fromEntries(pricingSkus.value.map((item) => [
  item.skuId, createSalePriceDraft(item, unpricedPending.has(item.skuId) ? draftCoefficient : undefined),
])));
const submitted = ref(false);
const saving = ref(false);
const ready = ref(false);
const batchVisible = ref(false);
const batchPrice = ref('');
const batchSubmitted = ref(false);
const batchFormRoot = ref<HTMLElement>();
const batchFilters = reactive<Record<string, string[]>>({});
const batchSkuValue = (item: StoreSkuPrice, key: string) =>
  key === '__sku_label__' ? item.label : String(item.salesAttributes?.[key] ?? item[key as keyof StoreSkuPrice] ?? '');
const batchOptions = computed(() => {
  const dimensions = props.product.skus.some((item) => item.displayMode === 'layered')
    ? props.product.specDimensions
    : [];
  const fields = dimensions.length
    ? dimensions.map((item) => ({ key: item.key, label: item.name }))
    : [{ key: '__sku_label__', label: '商品规格' }];
  return fields.map((field) => ({
    ...field,
    values: [...new Set(pricingSkus.value.map((item) => batchSkuValue(item, field.key)).filter(Boolean))],
  }));
});
const batchSkus = computed(() =>
  pricingSkus.value.filter((item) =>
    batchOptions.value.every((field) => {
      const selected = batchFilters[field.key] ?? [];
      return !selected.length || selected.includes(batchSkuValue(item, field.key));
    }),
  ),
);
function openBatchSalePrice() {
  batchPrice.value = '';
  batchSubmitted.value = false;
  Object.keys(batchFilters).forEach((key) => delete batchFilters[key]);
  batchVisible.value = true;
}
function toggleBatchValue(key: string, value: string) {
  const selected = batchFilters[key] ?? [];
  batchFilters[key] = selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value];
}
function applyBatchSalePrice() {
  batchSubmitted.value = true;
  const value = batchPrice.value.trim();
  if (value && !isValidSpecPriceNumber(value)) return rejectFormSubmission(batchFormRoot.value);
  if (!batchSkus.value.length) return adminFeedback.warning('当前条件下没有可批量填写的规格');
  if (value) batchSkus.value.forEach((item) => editDraftPrice(drafts[item.skuId], value, item.costPrice));
  batchVisible.value = false;
}
interface CategoryOption {
  label: string;
  value: number;
  children?: CategoryOption[];
}
const tree = computed(() => storeCategoryTree(categories.value));
const categoryOptions = computed(() => {
  const options = (parentId: number | null): CategoryOption[] =>
    (tree.value.children.get(parentId) ?? []).map((item) => ({
      label: item.name,
      value: item.id,
      ...(tree.value.leafIds.has(item.id) ? {} : { children: options(item.id) }),
    }));
  return options(null);
});
const selectedLeaf = computed(() =>
  categories.value.find(item => item.id === form.categoryId && tree.value.leafIds.has(item.id)),
);
function mayCarryIncomplete(item: StoreSkuPrice) {
  if (unpricedPending.has(item.skuId) || (item.priceMode === 'auto' && item.salePrice == null && item.saleCoefficient == null)) return false;
  return (form.categoryId !== props.product.storeCategoryId || item.priceMode === 'auto') &&
    carriesPrice(drafts[item.skuId], item);
}
const categoryChanged = computed(() => (form.categoryId ?? null) !== props.product.storeCategoryId);
function canLeaveBlank(item: StoreSkuPrice, field: 'salePrice' | 'saleCoefficient') {
  return item[field] == null && (mayCarryIncomplete(item) || (archivedIds.has(item.skuId) && !priceChanged(item)));
}
function priceChanged(item: StoreSkuPrice) {
  const draft = drafts[item.skuId];
  if (unpricedPending.has(item.skuId)) return draft.mode === 'manual';
  return draft.mode !== (item.priceMode || 'manual') || !carriesPrice(draft, item);
}
function priceComplete(item: StoreSkuPrice) {
  const draft = drafts[item.skuId];
  return isValidSpecPriceNumber(draft.price) && isValidSpecPriceNumber(draft.coefficient);
}

const changedPriceRows = computed(() => pricingSkus.value.filter(priceChanged));
const priceRowsWithRemovals = computed(() => pricingSkus.value.filter((item) =>
  priceChanged(item) || (ready.value && selectedLeaf.value && pendingPrices.value.has(item.skuId) && priceComplete(item)),
));
const removalOnly = computed(() => removedSkuIds.value.length > 0 && !categoryChanged.value && !priceRowsWithRemovals.value.length);
const coefficient = computed(() => selectedLeaf.value?.coefficient ?? null);
const sku = (id: number) => pricingSkus.value.find((item) => item.skuId === id)!;
const canFollow = (id: number) => ready.value && coefficient.value != null && sku(id).costPrice != null;
function changeCategory() {
  pricingSkus.value.forEach((item) =>
    changeDraftCategory(drafts[item.skuId], item, coefficient.value, unpricedPending.has(item.skuId)));
}
function toggleSource(id: number) {
  if (drafts[id].mode === 'auto') drafts[id].mode = 'manual';
  else if (canFollow(id)) {
    drafts[id].mode = 'auto';
    drafts[id].coefficient = String(coefficient.value);
    drafts[id].price = calculateSalePrice(sku(id).costPrice, coefficient.value);
  }
}
onMounted(async () => {
  try {
    categories.value = await listStoreFinishedEditCategories(props.product.productId);
    props.product.skus.forEach((item) => {
      if (unpricedPending.has(item.skuId)) changeDraftCategory(drafts[item.skuId], item, coefficient.value, true);
    });
    ready.value = true;
  } catch (error) {
    adminFeedback.error(getSafeErrorMessage(error, '门店分类加载失败'));
  }
});
const formOperation = useOperationPreflight(() => props.product.productId);
formOperation.onInvalidate(() => { saving.value = false; });
const serverFeedback = useBoundServerFields(ready, productFormRoot, () => {
  const fields: Record<string, unknown> = { storeCategoryId: form.categoryId };
  for (const [id, draft] of Object.entries(drafts)) {
    fields[`skus.${id}.salePrice`] = draft.price;
    fields[`skus.${id}.saleCoefficient`] = draft.coefficient;
  }
  return fields;
});
async function save() {
  const removals = removedSkuIds.value;
  const removeOnly = removalOnly.value;
  if (saving.value || (!removeOnly && (!ready.value || !selectedLeaf.value))) return;
  const current = formOperation.capture();
  let reportFieldError: ReturnType<typeof serverFeedback.begin> | undefined;
  saving.value = true;
  try {
    if (!removeOnly) {
      submitted.value = true;
      const valid = await formRef.value?.validate();
      if (!current()) return;
      if (valid !== true) return rejectFormSubmission(productFormRoot.value);
    }
    const categoryId = removeOnly ? props.product.storeCategoryId : selectedLeaf.value?.id;
    if (categoryId === undefined) return;
    const rows = removals.length && !categoryChanged.value
      ? priceRowsWithRemovals.value
      : [...props.product.skus, ...changedPriceRows.value.filter((item) => archivedIds.has(item.skuId))];
    if (
      rows.some(
        (item) =>
          !mayCarryIncomplete(item) &&
          !priceComplete(item),
      )
    )
      return rejectFormSubmission(productFormRoot.value);
    reportFieldError = serverFeedback.begin();
    const product = await saveStoreFinishedEdit(props.product, {
      storeCategoryId: categoryId,
      ...(removals.length ? { removedSkuIds: removals } : {}),
      expectedSpecRevision: props.product.specRevision,
      skus: rows.map((item) => ({
        skuId: item.skuId,
        ...(categoryId !== props.product.storeCategoryId &&
          drafts[item.skuId].mode === item.priceMode &&
          (item.priceMode === 'auto' || carriesPrice(drafts[item.skuId], item))
          ? { preservePricing: true } : {}),
        salePrice: drafts[item.skuId].price === '' ? null : Number(drafts[item.skuId].price),
        priceMode: drafts[item.skuId].mode,
        saleCoefficient: drafts[item.skuId].coefficient === '' ? null : Number(drafts[item.skuId].coefficient),
      })),
    });
    if (!current()) return;
    if (removals.length) adminFeedback.success('保存成功');
    else adminFeedback.actionSuccess({ action: '修改', target: '商品' });
    resetRemovedSpecs();
    emit('saved', product);
  } catch (error) {
    if (!current()) return;
    if (await reportFieldError?.(error)) return;
    adminFeedback.error(getSafeErrorMessage(error, '保存商品失败'));
  } finally {
    if (current()) saving.value = false;
  }
}

const saveIndicator = useDelayedLoading(() => Boolean(saving.value));
</script>

<style scoped>
@import url('../shared/index.css');

.form-shell {
  grid-template-columns: minmax(0, 1fr);
}
</style>
