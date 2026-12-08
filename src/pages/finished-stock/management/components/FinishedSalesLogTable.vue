<template>
  <div ref="layoutHost">
    <t-table
      ref="logTable"
      class="sales-log-table"
      row-key="rowKey"
      size="small"
      :data="rows"
      :columns="columns"
      :rowspan-and-colspan="span"
      bordered
      table-layout="auto"
      table-content-width="100%"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, h, onBeforeUnmount, onMounted, ref } from 'vue';
import { getLoginUser } from '@/services/auth';
import { useCommodityModule } from '@/composables/useCommodityModule';
import PriceSourceToggle from './PriceSourceToggle.vue';
import { Tag, Text as TypographyText, type PrimaryTableCol, type TableRowData } from 'tdesign-vue-next';
import { layeredCellSpan, orderLayeredRows } from '../layeredSpecs';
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
  priceOnly?: boolean;
  storeMode?: boolean;
  supplyEdit?: boolean;
  side?: 'before' | 'after';
}>();
// The dialog's zoom transform changes measured widths without resizing the
// table's layout box. Recalculate native sticky offsets once that zoom ends.
const layoutHost = ref<HTMLElement>();
const logTable = ref<{ refreshTable: () => void }>();
let animationDialog: Element | null = null;
function refreshAfterDialogAnimation(event: Event) {
  if (event.target === animationDialog) logTable.value?.refreshTable();
}
onMounted(() => {
  animationDialog = layoutHost.value?.closest('.t-dialog') ?? null;
  animationDialog?.addEventListener('animationend', refreshAfterDialogAnimation);
  animationDialog?.addEventListener('animationcancel', refreshAfterDialogAnimation);
});
onBeforeUnmount(() => {
  animationDialog?.removeEventListener('animationend', refreshAfterDialogAnimation);
  animationDialog?.removeEventListener('animationcancel', refreshAfterDialogAnimation);
});
type LoggedVariant = Partial<FinishedProductVariant> & {
  skuId?: number;
  variantKey?: string;
  saleCoefficient?: number;
  salePrice?: number;
  priceMode?: string;
  specRemoval?: 'pending' | 'handled';
  specPricingPending?: boolean;
  peerSkuIds?: number[];
};
const variantIdentity = (row: { skuId?: number; id?: number; variantKey?: string }) =>
  row.skuId ?? row.variantKey ?? row.id;
const accessory = useCommodityModule().scope === 'accessory';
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
  const presented = accessory && props.side === 'before'
    ? candidates.filter((row) => !row.specPricingPending)
    : candidates;
  return visibleSalesSpecRows(presented, (row) => ({
    skuId: variantIdentity(row),
    removed: locallyRemoved(row),
    dimensions: dimensions.value.map((dimension) => row.salesAttributes?.[dimension.key]),
    peerSkuIds: legacyRemoved(row) && previousSkuIds.length ? previousSkuIds : row.peerSkuIds,
  }));
});
function variantState(variant: LoggedVariant) {
  const other = otherBySku.value.get(variantIdentity(variant));
  if (locallyRemoved(variant)) return 'deleted';
  if (props.side === 'before' && (other?.specRemoval === 'handled' || (props.supplyEdit && !recordedHistory.value && !other))) {
    return 'removed';
  }
  if (props.side === 'after' && !variant.specRemoval &&
      ((props.supplyEdit && !other) || (accessory && (!other || other.specPricingPending)))) return 'added';
  return '';
}
const rowState = (row: TableRowData) => row.specLogState as string;
const guidePrices = computed(() => list<FinishedProductGuidePrice>('指导价'));
const prices = computed(() => list<FinishedProductPrice>('层级价格'));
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
        recordedSkuId: variant.skuId ?? variant.id,
        specLogState: variantState(variant),
        specPricingPending: variant.specPricingPending,
        cost: comparableCell(view, variant, 'cost'),
        guide,
        quantity: variant.stock,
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
const baseColumns = computed<PrimaryTableCol<TableRowData>[]>(() => [
  ...(dimensions.value.length
    ? dimensions.value.map((d) => ({ colKey: d.key, title: d.name, minWidth: 130, fixed: 'left' as const }))
    : [
        {
          colKey: 'specText',
          title: '商品规格',
          minWidth: 270,
          fixed: 'left' as const,
          cell: (_h: unknown, { row }: { row: TableRowData }) =>
            isSupplyChain.value
              ? h('div', [
                  h('div', text(row.specText)),
                  h('div', { class: 'historical-sku-id' }, `SKU ID：${text(row.recordedSkuId)}`),
                ])
              : row.specText,
        },
      ]),
  { colKey: 'cost', title: '成本价', minWidth: 100, cell: (_h, { row }) => money(row.cost) },
  {
    colKey: 'guide',
    title: '指导价',
    minWidth: 150,
    cell: (_h, { row }) =>
      priceCell(
        row.guide?.priceCoefficient,
        row.guide?.price,
        showGuidePriceSource.value ? row.guide?.priceSource : undefined,
      ),
  },
  ...levels.value.map(([id, name]) => ({
    colKey: `level_${id}`,
    title: props.storeMode ? `${name}价` : name,
    minWidth: 170,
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
          minWidth: 170,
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
          minWidth: 80,
          cell: (_h: unknown, { row }: { row: TableRowData }) => text(row.quantity),
        },
      ]
    : []),
  ...extraFields.value.map((key) => ({ colKey: key, title: attributeName(key), minWidth: 130 })),
]);
function comparableCell(snapshot: Record<string, unknown>, variant: LoggedVariant, key: string): unknown {
  const guides = (snapshot['指导价'] || []) as FinishedProductGuidePrice[];
  const partners = (snapshot['层级价格'] || []) as FinishedProductPrice[];
  const guide = guides.find((item) => variantIdentity(item) === variantIdentity(variant));
  if (key === 'specText') return variant.variantLabel;
  if (key === 'quantity') return variant.stock;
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
        return h(
          'div',
          {
            class: {
              'sales-value-changed': !shared && (state === 'removed' || (!state && changedCell(context.row, column.colKey!))),
              'sales-value-added': !shared && state === 'added',
              'sales-value-deleted': !shared && state === 'deleted',
            },
          },
          [
            content,
            ...(context.row.specPricingPending && column.colKey === (dimensions.value.at(-1)?.key ?? 'specText')
              ? [h('div', [h(Tag, { theme: 'primary', variant: 'light', size: 'small' }, () => '供应链新增')])]
              : []),
          ],
        );
      },
    })),
);
const span = ({ rowIndex, col }: { rowIndex: number; col: PrimaryTableCol<TableRowData> }) =>
  layeredCellSpan(
    rows.value.map((row) => dimensions.value.map((d) => String((row as TableRowData)[d.key] ?? ''))),
    rowIndex,
    dimensions.value.findIndex((d) => d.key === col.colKey),
  );
</script>
<style scoped>
/* Keep sticky rowspan cells inside the table scrollport's paint boundary,
   including when the table starts below the dialog's visible area. */
.sales-log-table :deep(.t-table__content) {
  contain: paint;
}

.sales-log-table :deep(.historical-sku-id) {
  margin-top: var(--td-comp-margin-xs);
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
}

.sales-log-table :deep(.sales-value-added) {
  color: var(--td-brand-color-active);
}
.sales-log-table :deep(.sales-value-deleted) {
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
