<template>
  <div ref="layoutHost">
    <t-table
      ref="logTable"
      class="sales-log-table"
      row-key="rowKey"
      size="small"
      :data="rows"
      :columns="layoutColumns"
      :rowspan-and-colspan="span"
      bordered
      :table-layout="layoutWidths.length ? 'fixed' : 'auto'"
      :table-content-width="tableContentWidth"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, h, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { getLoginUser } from '@/services/auth';
import PriceSourceToggle from './PriceSourceToggle.vue';
import SpecThumbnail from '../../shared/SpecThumbnail.vue';
import { Tag, Text as TypographyText, type PrimaryTableCol, type TableRowData } from 'tdesign-vue-next';
import { layeredCellKey, layeredCellSpan, orderLayeredRows } from '../layeredSpecs';
import { visibleSalesSpecRows } from '../../shared/inlineRemovedSpecs';
import type {
  FinishedSpecDimension,
  FinishedProductVariant,
  FinishedProductGuidePrice,
  FinishedProductPrice,
  FinishedProductAttributeEntry,
} from '@/services/finishedProducts';
const props = defineProps<{
  snapshot: Record<string, unknown>;
  other: Record<string, unknown>;
  highlightChanges?: boolean;
  addedTierId?: number;
  priceOnly?: boolean;
  storeMode?: boolean;
  supplyEdit?: boolean;
  side?: 'before' | 'after';
  sharedColumnWidths?: ReadonlyMap<string, number>;
}>();
const emit = defineEmits<{
  measureColumns: [widths: ReadonlyMap<string, number>, viewportWidth: number];
}>();
// The dialog's zoom transform changes measured widths without resizing the
// table's layout box. Recalculate native sticky offsets once that zoom ends.
const layoutHost = ref<HTMLElement>();
const logTable = ref<{ refreshTable: () => void }>();
const filledWidths = ref<number[]>([]);
let viewportObserver: ResizeObserver | undefined;
let animationDialog: Element | null = null;

function fitLogColumns() {
  const viewport = layoutHost.value?.querySelector<HTMLElement>('.t-table__content');
  const table = viewport?.querySelector('table');
  const headings = Array.from(table?.tHead?.rows[0]?.cells ?? []);
  if (!viewport?.clientWidth || !table || !headings.length || headings.length !== columns.value.length) return;

  // Measure intrinsic widths without the previous fill. These layout widths ignore dialog zoom.
  const previousTableStyle = table.style.cssText;
  const columnElements = Array.from(table.querySelectorAll<HTMLElement>('colgroup > col'));
  const previousColumnWidths = columnElements.map((column) => column.style.width);
  let measured: number[];
  let space: number;
  try {
    table.style.tableLayout = 'auto';
    table.style.width = 'max-content';
    columnElements.forEach((column) => (column.style.width = ''));
    space = viewport.clientWidth - table.offsetWidth;
    measured = headings.map((heading) => Number.parseFloat(getComputedStyle(heading).width));
  } finally {
    table.style.cssText = previousTableStyle;
    columnElements.forEach((column, index) => (column.style.width = previousColumnWidths[index]));
  }
  if (measured.some((width) => !Number.isFinite(width) || width <= 0)) return;
  if (props.sharedColumnWidths) {
    const widths = new Map(columns.value.map((column, index) => [String(column.colKey), measured[index]]));
    emit('measureColumns', widths, viewport.clientWidth);
    return;
  }

  const expanded = space > 0 ? measured.map((width) => width + space / measured.length) : [];
  if (expanded.length !== filledWidths.value.length || expanded.some((width, i) => width !== filledWidths.value[i])) {
    filledWidths.value = expanded;
  }
}
function refreshAfterDialogAnimation(event: Event) {
  if (event.target === animationDialog) logTable.value?.refreshTable();
}
onMounted(() => {
  animationDialog = layoutHost.value?.closest('.t-dialog') ?? null;
  animationDialog?.addEventListener('animationend', refreshAfterDialogAnimation);
  animationDialog?.addEventListener('animationcancel', refreshAfterDialogAnimation);
  const viewport = layoutHost.value?.querySelector('.t-table__content');
  if (viewport && typeof ResizeObserver !== 'undefined') {
    viewportObserver = new ResizeObserver(fitLogColumns);
    viewportObserver.observe(viewport);
  }
  fitLogColumns();
});
onBeforeUnmount(() => {
  animationDialog?.removeEventListener('animationend', refreshAfterDialogAnimation);
  animationDialog?.removeEventListener('animationcancel', refreshAfterDialogAnimation);
  viewportObserver?.disconnect();
});
type LoggedVariant = Partial<FinishedProductVariant> & {
  specImage?: {
    field: string;
    mediaId: number;
    resource?: { available: boolean; url?: string; message?: string };
  } | null;
  skuId?: number;
  variantKey?: string;
  saleCoefficient?: number;
  salePrice?: number;
  priceMode?: string;
  specRemoval?: 'pending' | 'handled';
  specPricingPending?: boolean;
  peerSkuIds?: number[];
  removedLeafKey?: string;
  firstGroupSkuIds?: number[];
  removedFirstGroupKey?: string;
};
const variantIdentity = (row: { skuId?: number; id?: number; variantKey?: string }) =>
  row.skuId ?? row.variantKey ?? row.id;
const isSupplyChain = computed(() => getLoginUser().clientCode === 'supply-chain');
const showGuidePriceSource = computed(() => !props.storeMode && getLoginUser().clientCode === 'admin');
function list<T>(field: string): T[] {
  return Array.isArray(props.snapshot[field]) ? (props.snapshot[field] as T[]) : [];
}
function otherList<T>(field: string): T[] {
  return Array.isArray(props.other[field]) ? (props.other[field] as T[]) : [];
}
const attributes = computed(() => list<FinishedProductAttributeEntry>('商品属性'));
const ownVariants = computed(() => {
  if (Array.isArray(props.snapshot['销售规格'])) return list<LoggedVariant>('销售规格');
  const source = [...list<FinishedProductGuidePrice>('指导价'), ...list<FinishedProductPrice>('层级价格')];
  return [
    ...new Map(
      source.map((price) => [
        variantIdentity(price),
        {
          skuId: price.skuId,
          variantKey: (price as { variantKey?: string }).variantKey,
          variantLabel: price.variantLabel,
        } as LoggedVariant,
      ]),
    ).values(),
  ];
});
const otherVariants = computed(() => otherList<LoggedVariant>('销售规格'));
const ownBySku = computed(() => new Map(ownVariants.value.map((row) => [variantIdentity(row), row])));
const otherBySku = computed(() => new Map(otherVariants.value.map((row) => [variantIdentity(row), row])));
const recordedHistory = computed(() =>
  [...ownVariants.value, ...otherVariants.value].some((row) => row.specRemoval != null),
);
const snapshotMode = (variants: LoggedVariant[]) =>
  (variants.find((row) => !row.specRemoval) ?? variants[0])?.displayMode;
const dimensions = computed(() =>
  snapshotMode(ownVariants.value) === 'layered' ? list<FinishedSpecDimension>('规格维度') : [],
);
const legacyLayeredComparison = computed(() => props.supplyEdit && !recordedHistory.value
  && dimensions.value.length > 0 && snapshotMode(otherVariants.value) === 'layered'
  && dimensions.value.map((dimension) => dimension.key).join()
    === otherList<FinishedSpecDimension>('规格维度').map((dimension) => dimension.key).join());
const legacyRemoved = (variant: LoggedVariant) =>
  props.side === 'after' && legacyLayeredComparison.value && !ownBySku.value.has(variantIdentity(variant));
const locallyRemoved = (variant: LoggedVariant) => variant.specRemoval === 'handled' || legacyRemoved(variant);
const variants = computed(() => {
  const candidates = props.side === 'after' && legacyLayeredComparison.value
    ? [
        ...otherVariants.value.map((row) => ownBySku.value.get(variantIdentity(row)) ?? row),
        ...ownVariants.value.filter((row) => !otherBySku.value.has(variantIdentity(row))),
      ]
    : ownVariants.value;
  const previousSkuIds = otherVariants.value.flatMap((variant) => {
    const id = variantIdentity(variant);
    return typeof id === 'number' ? [id] : [];
  });
  const presented = props.side === 'before'
    ? candidates.filter((row) => !row.specPricingPending || row.specRemoval != null)
    : candidates;
  const visible = new Set(visibleSalesSpecRows(presented, (row) => ({
    skuId: variantIdentity(row),
    removed: locallyRemoved(row),
    dimensions: dimensions.value.map((dimension) => row.salesAttributes?.[dimension.key]),
    groupIds: dimensions.value.map((dimension) => row.specGroupIds?.[dimension.key]),
    peerSkuIds: legacyRemoved(row) && previousSkuIds.length ? previousSkuIds : row.peerSkuIds,
    removalLeafIndex: dimensions.value.findIndex((dimension) => dimension.key === row.removedLeafKey),
    firstGroupSkuIds: row.firstGroupSkuIds,
    removalFirstGroupIndex: dimensions.value.findIndex((dimension) => dimension.key === row.removedFirstGroupKey),
  })));
  return presented.filter((row) => {
    if (visible.has(row)) return true;
    if (props.supplyEdit && isSupplyChain.value && locallyRemoved(row) && row.specImage) return true;
    const after = otherBySku.value.get(variantIdentity(row));
    return props.side === 'before' && row.specRemoval === 'handled' && after != null
      && !after.specRemoval && !after.specPricingPending;
  });
});
function variantState(variant: LoggedVariant) {
  const other = otherBySku.value.get(variantIdentity(variant));
  if (locallyRemoved(variant)) return 'deleted';
  if (props.side === 'before' && (other?.specRemoval === 'handled' || (props.supplyEdit && !recordedHistory.value && !other))) {
    return 'removed';
  }
  const hasBeforeSpecs = Array.isArray(props.other['销售规格']);
  if (props.side === 'after' && !variant.specRemoval &&
      (other?.specRemoval != null || other?.specPricingPending ||
        (!other && (props.supplyEdit || hasBeforeSpecs)))) return 'added';
  return '';
}
const rowState = (row: TableRowData) => row.specLogState as string;
const guidePrices = computed(() => list<FinishedProductGuidePrice>('指导价'));
const prices = computed(() => list<FinishedProductPrice & { tierRemoved?: boolean }>('层级价格'));
const deletedTier = computed(() =>
  props.side === 'after' && !props.storeMode && !isSupplyChain.value
    ? prices.value.find((price) => price.tierRemoved)?.storeLevelId
    : undefined,
);
const levels = computed(() => [
  ...new Map(
    [...prices.value, ...(props.supplyEdit ? [] : otherList<FinishedProductPrice>('层级价格'))].map((price) => [
      price.storeLevelId,
      price.storeLevelName || `价格层级${price.storeLevelId}`,
    ]),
  ).entries(),
]);
const extraFields = computed(() =>
  [
    ...new Set(
      [...variants.value, ...(props.supplyEdit ? [] : otherList<LoggedVariant>('销售规格'))].flatMap((row) =>
        Object.keys(row.salesAttributes || {}),
      ),
    ),
  ]
    .filter((key) => !dimensions.value.some((d) => d.key === key))
    .sort((a, b) => {
      const order = (props.snapshot['字段顺序'] as { sales?: string[] } | undefined)?.sales;
      if (!order) return 0;
      const rank = (key: string) => {
        const index = order.indexOf(key);
        return index < 0 ? order.length : index;
      };
      return rank(a) - rank(b);
    }),
);
const attributeName = (key: string) =>
  (props.snapshot['销售属性名称'] as Record<string, string> | undefined)?.[key] ||
  dimensions.value.find((item) => item.key === key)?.name ||
  attributes.value.find((item) => key === `attribute_${item.attributeId}`)?.attributeName ||
  '历史属性（名称未记录）';
const text = (value: unknown) => (value == null || value === '' ? '-' : String(value));
const money = (value: number | string | null | undefined) =>
  value == null || value === '' ? '-' : Number(value).toFixed(2);
const priceCell = (coefficient?: number, price?: number, source?: string) =>
  props.storeMode
    ? money(price)
    : h('div', [
        h('div', `系数：${money(coefficient)}`),
        h('div', { class: 'historical-price-line' }, [
          h('span', `价格：${money(price)}`),
          ...(source
            ? [
                h(PriceSourceToggle, {
                  source: source === 'auto' ? 'auto' : 'manual',
                  available: false,
                  readonly: true,
                }),
              ]
            : []),
        ]),
      ]);
const rows = computed(() =>
  orderLayeredRows(
    variants.value.map((variant, index) => {
      const ghost = legacyRemoved(variant);
      const view = ghost ? props.other : props.snapshot;
      const historicalGuides = ghost ? otherList<FinishedProductGuidePrice>('指导价') : guidePrices.value;
      const historicalPrices = ghost ? otherList<FinishedProductPrice>('层级价格') : prices.value;
      const guide = historicalGuides.find((price) => variantIdentity(price) === variantIdentity(variant));
      return {
        ...variant.salesAttributes,
        rowKey: index,
        specText: variant.variantLabel,
        specImage: props.supplyEdit && isSupplyChain.value ? variant.specImage : undefined,
        recordedSkuId: variant.skuId ?? variant.id,
        specGroupIds: variant.specGroupIds,
        specLogState: variantState(variant),
        cost: comparableCell(view, variant, 'cost'),
        guide,
        quantity: variant.stock,
        allowOversell: variant.allowOversell,
        sale: variant,
        skuId: variantIdentity(variant),
        ...Object.fromEntries(
          levels.value.map(([id]) => [
            `level_${id}`,
            historicalPrices.find(
              (price) => variantIdentity(price) === variantIdentity(variant) && price.storeLevelId === id,
            ),
          ]),
        ),
      };
    }),
    dimensions.value,
  ),
);
function specValue(row: TableRowData, key: string) {
  const label = text(row[key]);
  const image: LoggedVariant['specImage'] = row.specImage;
  if (image?.field !== key) return label;
  const resource = image.resource;
  const picture = resource?.available && resource.url
    ? h(SpecThumbnail, { image: { field: key, mediaId: image.mediaId, url: resource.url }, field: key, label })
    : h('span', { class: 'historical-image-missing' }, resource?.message || '历史媒体已不可用');
  return h('span', { title: resource?.message }, [picture, label]);
}
const baseColumns = computed<PrimaryTableCol<TableRowData>[]>(() => [
  ...(dimensions.value.length
    ? dimensions.value.map((d) => ({
        colKey: d.key, title: d.name, fixed: 'left' as const,
        cell: (_h: unknown, { row }: { row: TableRowData }) => specValue(row, d.key),
      }))
    : [
        {
          colKey: 'specText',
          title: '商品规格',
          fixed: 'left' as const,
          cell: (_h: unknown, { row }: { row: TableRowData }) =>
            isSupplyChain.value
              ? h('div', [
                  h('div', [specValue(row, 'specText')]),
                  h('div', { class: 'historical-sku-id' }, `SKU ID：${text(row.recordedSkuId)}`),
                ])
              : row.specText,
        },
      ]),
  { colKey: 'cost', title: '成本价', cell: (_h, { row }) => money(row.cost) },
  {
    colKey: 'guide',
    title: '指导价',
    cell: (_h, { row }) =>
      priceCell(
        row.guide?.priceCoefficient,
        row.guide?.price,
        showGuidePriceSource.value ? row.guide?.priceSource : undefined,
      ),
  },
  ...levels.value.map(([id, name]) => ({
    colKey: `level_${id}`,
    title: props.addedTierId != null && id === props.addedTierId
      ? () => h(Tag, { theme: 'primary', variant: 'light' }, () => name + '（新增）')
      : deletedTier.value != null && id === deletedTier.value
      ? () => h('span', { class: 'sales-value-deleted' }, name)
      : props.storeMode ? `${name}价` : name,
    cell: (_h: unknown, { row }: { row: TableRowData }) =>
      row[`level_${id}`]?.missingReason
        ? h(TypographyText, { theme: 'error' }, () => row[`level_${id}`].missingReason)
        : priceCell(row[`level_${id}`]?.priceCoefficient, row[`level_${id}`]?.price, row[`level_${id}`]?.priceSource),
  })),
  ...(props.storeMode &&
  [...variants.value, ...(props.supplyEdit ? [] : otherList<LoggedVariant>('销售规格'))].some(
    (variant) => 'salePrice' in variant || 'saleCoefficient' in variant || 'priceMode' in variant,
  )
    ? [
        {
          colKey: 'sale',
          title: '商品售价',
          cell: (_h: unknown, { row }: { row: TableRowData }) =>
            h('div', [
              h('div', `系数：${money(row.sale?.saleCoefficient)}`),
              h('div', { class: 'historical-price-line' }, [
                h('span', `价格：${money(row.sale?.salePrice)}`),
                ...(row.sale?.priceMode
                  ? [
                      h(PriceSourceToggle, {
                        source: row.sale.priceMode === 'auto' ? 'auto' : 'manual',
                        available: false,
                        readonly: true,
                      }),
                    ]
                  : []),
              ]),
            ]),
        },
      ]
    : []),
  ...(!props.priceOnly
    ? [
        {
          colKey: 'quantity',
          title: '数量',
          cell: (_h: unknown, { row }: { row: TableRowData }) => text(row.quantity),
        },
      ]
    : []),
  ...(!props.priceOnly && isSupplyChain.value && variants.value.some((variant) => variant.allowOversell != null)
    ? [{
        colKey: 'allowOversell',
        title: '允许超卖',
        cell: (_h: unknown, { row }: { row: TableRowData }) => row.allowOversell == null ? '—' : row.allowOversell ? '是' : '否',
      }]
    : []),
  ...extraFields.value.map((key) => ({ colKey: key, title: attributeName(key) })),
]);
function comparableCell(snapshot: Record<string, unknown>, variant: LoggedVariant, key: string): unknown {
  const guides = (snapshot['指导价'] || []) as FinishedProductGuidePrice[];
  const partners = (snapshot['层级价格'] || []) as FinishedProductPrice[];
  const guide = guides.find((item) => variantIdentity(item) === variantIdentity(variant));
  if (key === 'specText') return variant.variantLabel;
  if (key === 'quantity') return variant.stock;
  if (key === 'allowOversell') return variant.allowOversell;
  if (key === 'sale') return [variant.saleCoefficient, variant.salePrice, variant.priceMode];
  if (key === 'cost') {
    if (isSupplyChain.value) return variant.costPrice;
    return (
      (props.storeMode ? undefined : variant.costPrice) ??
      guide?.costPrice ??
      partners.find((item) => variantIdentity(item) === variantIdentity(variant))?.costPrice
    );
  }
  if (key === 'guide')
    return showGuidePriceSource.value
      ? [guide?.priceCoefficient, guide?.price, guide?.priceSource]
      : [guide?.priceCoefficient, guide?.price];
  if (key.startsWith('level_')) {
    const price = partners.find(
      (item) => variantIdentity(item) === variantIdentity(variant) && String(item.storeLevelId) === key.slice(6),
    );
    return [price?.priceCoefficient, price?.price, price?.priceSource];
  }
  return variant.salesAttributes?.[key];
}
function changedCell(row: TableRowData, key: string): boolean {
  if (!props.highlightChanges) return false;
  const variant = variants.value.find((item) => variantIdentity(item) === row.skuId);
  if (!variant) return false;
  const candidates = otherList<LoggedVariant>('销售规格');
  const sameLabel = candidates.filter((item) => item.variantLabel === variant.variantLabel);
  const previous =
    candidates.find((item) => variantIdentity(item) === variantIdentity(variant)) ||
    (sameLabel.length === 1 ? sameLabel[0] : undefined);
  if (!previous) return true;
  if (props.supplyEdit && isSupplyChain.value) {
    const imageId = (item: LoggedVariant) => item.specImage?.field === key ? item.specImage.mediaId : undefined;
    if (imageId(variant) !== imageId(previous)) return true;
  }
  return (
    JSON.stringify(comparableCell(props.snapshot, variant, key)) !==
    JSON.stringify(comparableCell(props.other, previous, key))
  );
}
const columns = computed<PrimaryTableCol<TableRowData>[]>(() =>
  baseColumns.value
    .filter(
      (column) =>
        (!props.storeMode || column.colKey !== 'cost') &&
        (!props.storeMode || column.colKey !== 'guide' || guidePrices.value.length > 0) &&
        (!props.storeMode || column.colKey !== 'quantity' || variants.value.some((variant) => variant.stock != null)) &&
        (!isSupplyChain.value || (column.colKey !== 'guide' && !String(column.colKey).startsWith('level_'))),
    )
    .map((column) => ({
      ...column,
      cell: (render, context) => {
        const content =
          typeof column.cell === 'function' ? column.cell(render, context) : text(context.row[column.colKey!]);
        const state = rowState(context.row);
        const rowspan = span({ rowIndex: context.rowIndex, col: column }).rowspan ?? 0;
        const shared = rowspan > 1 &&
          rows.value.slice(context.rowIndex + 1, context.rowIndex + rowspan).some((row) => rowState(row) !== state);
        const showAddedTag = state === 'added' && column.colKey === (dimensions.value.at(-1)?.key ?? 'specText');
        return h(
          'div',
          {
            class: {
              'sales-value-changed': !shared && (state === 'removed' || (!state && changedCell(context.row, column.colKey!))),
              'sales-value-added': (!shared && state === 'added') ||
                (props.addedTierId != null && column.colKey === 'level_' + props.addedTierId),
              'sales-value-deleted': !shared && state === 'deleted',
              'sales-tier-deleted': deletedTier.value != null && column.colKey === `level_${deletedTier.value}`,
            },
          },
          [
            content,
            ...(showAddedTag
              ? [h('div', [h(Tag, { theme: 'primary', variant: 'light', size: 'small' }, () => '供应链新增')])]
              : []),
          ],
        );
      },
    })),
);
const layoutWidths = computed(() => {
  const shared = props.sharedColumnWidths;
  if (!shared) return filledWidths.value;
  const widths = columns.value.map((column) => shared.get(String(column.colKey)) ?? 0);
  return widths.every((width) => width > 0) ? widths : [];
});
const tableContentWidth = computed(() => {
  if (props.sharedColumnWidths && layoutWidths.value.length) {
    return `${layoutWidths.value.reduce((sum, width) => sum + width, 0)}px`;
  }
  return props.priceOnly || layoutWidths.value.length ? '100%' : 'max-content';
});
const layoutColumns = computed(() =>
  layoutWidths.value.length === columns.value.length
    ? columns.value.map((column, index) => ({ ...column, width: layoutWidths.value[index] }))
    : columns.value,
);
watch([rows, columns], fitLogColumns, { flush: 'post' });
const span = ({ rowIndex, col }: { rowIndex: number; col: PrimaryTableCol<TableRowData> }) =>
  layeredCellSpan(
    rows.value.map((row) => dimensions.value.map((d) => layeredCellKey(row, d.key))),
    rowIndex,
    dimensions.value.findIndex((d) => d.key === col.colKey),
    (index) => {
      if (!props.supplyEdit || !isSupplyChain.value) return;
      const row = rows.value[index];
      const other = otherBySku.value.get(row.skuId)?.specImage;
      const here = row.specImage?.field === col.colKey ? row.specImage?.mediaId : undefined;
      const there = other?.field === col.colKey ? other?.mediaId : undefined;
      return here || there ? JSON.stringify([here, there, rowState(row)]) : undefined;
    },
  );
</script>
<style scoped>
/* Keep sticky rowspan cells inside the table scrollport's paint boundary,
   including when the table starts below the dialog's visible area. */
.sales-log-table :deep(.t-table__content) {
  contain: paint;
}

.sales-log-table :deep(th),
.sales-log-table :deep(td) {
  white-space: nowrap;
}

.sales-log-table :deep(.historical-sku-id) {
  margin-top: var(--td-comp-margin-xs);
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
}

.sales-log-table :deep(.historical-image-missing) {
  margin-right: var(--td-comp-margin-s);
  font: var(--td-font-body-small);
}
.sales-log-table :deep(.sales-value-changed .spec-thumbnail) {
  border-color: var(--td-error-color);
}
.sales-log-table :deep(.sales-value-added) {
  color: var(--td-brand-color-active);
}
.sales-log-table :deep(.sales-value-deleted),
.sales-log-table :deep(.sales-tier-deleted),
.sales-log-table :deep(.sales-tier-deleted .price-source-badge) {
  color: var(--td-text-color-disabled);
  text-decoration: line-through;
}
.sales-log-table :deep(.sales-value-changed) {
  color: var(--td-error-color);
}
.sales-log-table :deep(.historical-price-line) {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-xs);
  white-space: nowrap;
}
.sales-log-table :deep(.historical-price-line .price-source-badge) {
  margin-top: 0;
}
</style>
