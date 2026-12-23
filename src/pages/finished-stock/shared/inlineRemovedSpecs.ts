import { computed, ref, watch } from 'vue';
import type { PrimaryTableCol, TableRowData } from 'tdesign-vue-next';
import type { CatalogSpecTask } from '@/services/catalogSpecChanges';
import type { FinishedSpecDimension } from '@/services/finishedProducts';
import { layeredCellKey, layeredCellSpan } from '../management/layeredSpecs';

export function useRemovedSpecDraft(product: () => { id: number; specChanges?: CatalogSpecTask[] } | null) {
  const removedSpecs = computed(() => product()?.specChanges?.filter((task) => task.state === 'removed') ?? []);
  const staged = ref<number[]>([]);
  const pending = computed(() => removedSpecs.value.filter((task) => !task.handled));
  const removedSkuIds = computed(() => staged.value.filter((id) => pending.value.some((task) => task.skuId === id)));
  const visibleRemovedSpecs = computed(() =>
    removedSpecs.value.map((task) => removedSkuIds.value.includes(task.skuId) ? { ...task, handled: true } : task),
  );

  function stageRemoval(id: number) {
    if (visibleRemovedSpecs.value.some((task) => task.skuId === id && !task.handled)) staged.value = [...staged.value, id];
  }

  function resetRemovedSpecs() {
    staged.value = [];
  }

  watch(() => product()?.id, resetRemovedSpecs, { flush: 'sync' });
  watch(removedSpecs, () => { staged.value = removedSkuIds.value; });

  return { visibleRemovedSpecs, removedSkuIds, stageRemoval, resetRemovedSpecs };
}

type ArchivedSpec = CatalogSpecTask['snapshot'];

function compareRemovalOrder(left: ArchivedSpec, right: ArchivedSpec) {
  return (right?.removalRevision ?? 0) - (left?.removalRevision ?? 0)
    || (right?.removedAt ?? 0) - (left?.removedAt ?? 0)
    || (left?.skuPosition ?? Number.MAX_SAFE_INTEGER) - (right?.skuPosition ?? Number.MAX_SAFE_INTEGER);
}

export function mergeRemovedSpecRows<T>(
  active: T[], removed: T[], skuId: (row: T) => number | undefined, snapshot: (row: T) => ArchivedSpec = () => undefined,
): T[] {
  const rows = [...active];
  const ordered = [...removed].sort((left, right) =>
    compareRemovalOrder(snapshot(left), snapshot(right)) || (skuId(left) ?? 0) - (skuId(right) ?? 0),
  );
  for (const row of ordered) {
    const savedPosition = snapshot(row)?.skuPosition;
    const position = savedPosition != null && savedPosition >= 0
      ? savedPosition
      : rows.findIndex((candidate) => (skuId(candidate) ?? 0) > (skuId(row) ?? 0));
    rows.splice(position < 0 ? rows.length : position, 0, row);
  }
  return rows;
}

type SpecId = number | string;
type SpecPeerLinks = Map<string, Map<SpecId, Set<SpecId>>>;
type SpecVisibility = {
  skuId?: SpecId;
  removed?: boolean;
  dimensions: readonly unknown[];
  groupIds?: readonly (string | undefined)[];
  peerSkuIds?: readonly SpecId[];
  removalLeafIndex?: number;
  firstGroupSkuIds?: readonly SpecId[];
  removalFirstGroupIndex?: number;
};

function linkPeers(links: SpecPeerLinks, key: string | undefined, skuId: SpecId | undefined, ids?: readonly SpecId[]) {
  if (!key || skuId == null || !ids?.length) return;
  const peers = links.get(key) ?? new Map<SpecId, Set<SpecId>>();
  const linked = peers.get(skuId) ?? new Set<SpecId>();
  // The earlier deletion snapshot may be the only one that names the other SKU.
  for (const peer of ids) {
    linked.add(peer);
    const siblings = peers.get(peer) ?? new Set<SpecId>();
    siblings.add(skuId);
    peers.set(peer, siblings);
  }
  peers.set(skuId, linked);
  links.set(key, peers);
}

function survivingPeers(links: SpecPeerLinks, active: Map<string, Set<SpecId>>) {
  const relatedByDimension = new Map<string, Set<SpecId>>();
  for (const [key, peers] of links) {
    const remaining = active.get(key);
    if (!remaining) continue;
    const related = new Set(remaining);
    const queue = [...remaining];
    for (const peer of queue) {
      for (const skuId of peers.get(peer) ?? []) {
        if (related.has(skuId)) continue;
        related.add(skuId);
        queue.push(skuId);
      }
    }
    relatedByDimension.set(key, related);
  }
  return relatedByDimension;
}

export function visibleSalesSpecRows<T>(rows: T[], describe: (row: T) => SpecVisibility): T[] {
  const entries = rows.map((row) => {
    const spec = describe(row);
    const values = spec.dimensions.map((value) => String(value ?? '').trim());
    const leafIndex = spec.removalLeafIndex == null || spec.removalLeafIndex < 0
      ? values.length - 1
      : spec.removalLeafIndex;
    const groupKey = values[leafIndex] ? `${leafIndex}:${values[leafIndex]}` : undefined;
    const firstIndex = Math.max(0, spec.removalFirstGroupIndex ?? 0);
    const firstGroupKey = values.length > 1 && values[firstIndex] ? `${firstIndex}:${values[firstIndex]}` : undefined;
    return { row, ...spec, values, path: JSON.stringify(values), groupKey, firstGroupKey, leafIndex, firstIndex };
  });
  const presentPaths = new Set<string>();
  const presentSkuIds = new Set<SpecId>();
  const presentFirstGroups = new Set<string>();
  const presentGroups = new Set<string>();
  const remainingByDimension = new Map<string, Set<SpecId>>();
  const peerLinks: SpecPeerLinks = new Map();
  const firstGroupLinks: SpecPeerLinks = new Map();
  for (const { removed, values, path, skuId, groupKey, peerSkuIds, firstGroupKey, firstGroupSkuIds, groupIds } of entries) {
    linkPeers(peerLinks, groupKey, skuId, peerSkuIds);
    linkPeers(firstGroupLinks, firstGroupKey, skuId, firstGroupSkuIds);
    if (removed) continue;
    presentPaths.add(path);
    groupIds?.forEach((id, index) => { if (id) presentGroups.add(index + ':' + id); });
    if (values.length > 1 && values[0]) presentFirstGroups.add(values[0]);
    if (skuId == null) continue;
    presentSkuIds.add(skuId);
    values.forEach((value, index) => {
      if (!value) return;
      const key = `${index}:${value}`;
      const remaining = remainingByDimension.get(key) ?? new Set<SpecId>();
      remaining.add(skuId);
      remainingByDimension.set(key, remaining);
    });
  }
  const relatedByDimension = survivingPeers(peerLinks, remainingByDimension);
  const relatedFirstGroups = survivingPeers(firstGroupLinks, remainingByDimension);
  return entries.filter(({ removed, values, groupKey, path, skuId, peerSkuIds, firstGroupKey, firstGroupSkuIds,
    groupIds, leafIndex, firstIndex }) => {
    if (!removed) return true;
    if (!groupKey || (skuId != null && presentSkuIds.has(skuId))) return false;
    if (values.length > 1) {
      const currentRoot = groupIds?.[0];
      if (currentRoot ? !presentGroups.has('0:' + currentRoot) : values[0] && !presentFirstGroups.has(values[0])) {
        return false;
      }
      const originalRoot = groupIds?.[firstIndex];
      if (originalRoot) {
        if (!presentGroups.has(firstIndex + ':' + originalRoot)) return false;
      } else if (firstGroupSkuIds != null && firstGroupKey && skuId != null
          && !relatedFirstGroups.get(firstGroupKey)?.has(skuId)) {
        return false;
      }
    }
    const leafId = groupIds?.[leafIndex];
    if (leafId) return presentGroups.has(leafIndex + ':' + leafId);
    const remaining = remainingByDimension.get(groupKey);
    if (!remaining) return false;
    const related = relatedByDimension.get(groupKey) ?? remaining;
    if (skuId != null && related.has(skuId)) return true;
    return peerSkuIds != null
      ? peerSkuIds.some((id) => related.has(id))
      : !presentPaths.has(path) && [...remaining].some((id) => typeof id === 'number' || !id.startsWith('draft:'));
  }).map(({ row }) => row);
}

export function dimensionsWithRemovedSpecs(
  dimensions: FinishedSpecDimension[], removed: CatalogSpecTask[], preserveOrder = false,
) {
  if (!removed.length) return dimensions;
  const basis = dimensions.length ? dimensions : removed.find((task) => task.snapshot?.dimensions?.length)?.snapshot?.dimensions ?? [];
  const ordered = preserveOrder
    ? [...removed].sort((left, right) => compareRemovalOrder(left.snapshot, right.snapshot))
    : removed;
  return basis.map((dimension) => {
    const values = [...dimension.values];
    for (const { snapshot } of ordered) {
      const value = snapshot?.variant?.salesAttributes?.[dimension.key];
      if (!value || values.includes(value)) continue;
      const position = preserveOrder ? snapshot?.dimensions?.find((item) => item.key === dimension.key)?.valuePosition : undefined;
      values.splice(position ?? values.length, 0, value);
    }
    return { ...dimension, values };
  });
}

export function removedSpecMessage(task: Pick<CatalogSpecTask, 'supplierRemoved' | 'operationsRemoved'>) {
  if (task.operationsRemoved) {
    return task.supplierRemoved === false ? '运营已删除此规格' : '供应链、运营均已删除此规格';
  }
  return '供应链已删除此规格';
}

function specRemovalState(row: TableRowData) {
  if (!row.removedSpec) return;
  return row.removedSpec.handled ? 'handled' : 'pending';
}

type SpecEditorCell = { rowIndex: number; col: PrimaryTableCol };
type SpecEditorSpan = (cell: SpecEditorCell) => { rowspan?: number } | undefined;

export function createSpecEditorCellSpan(rows: TableRowData[], fields: readonly string[], uploadField?: string | null) {
  const values = rows.map((row) => fields.map((key) => layeredCellKey(row, key)));
  return ({ rowIndex, col }: SpecEditorCell) => {
    const field = col.colKey;
    return layeredCellSpan(values, rowIndex, field == null ? -1 : fields.indexOf(field), (index) => {
      // Writable cells follow the attribute path. Archived rows retain their own read-only image.
      if (uploadField && field === uploadField) return rows[index].removedSpec ? index : 'active';
      const photo = rows[index].specPhoto;
      return photo?.field === field ? photo?.mediaId : undefined;
    });
  };
}

export function withSpecEditorCellStyles(columns: PrimaryTableCol[], rows: TableRowData[], span: SpecEditorSpan) {
  const states = rows.map(specRemovalState);
  if (!states.some(Boolean)) return columns;
  const sharedCellClass = ({ rowIndex, col }: SpecEditorCell) => {
    const rowspan = span({ rowIndex, col })?.rowspan ?? 0;
    return rowspan > 1 && states.slice(rowIndex + 1, rowIndex + rowspan).some((state) => state !== states[rowIndex])
      ? 'spec-mixed-shared-cell'
      : '';
  };
  return columns.map((column) => ({
    ...column,
    className: [
      ...(Array.isArray(column.className) ? column.className : column.className ? [column.className] : []),
      sharedCellClass,
    ],
  }));
}

export function removedSpecRowClass({ row }: { row: TableRowData }) {
  if (!row.removedSpec) return '';
  return row.removedSpec.handled ? 'supplier-removed spec-removal-handled' : 'supplier-removed spec-removal-pending';
}

export function removedSpecRowAttributes({ row }: { row: TableRowData }) {
  if (!row.removedSpec) return {};
  return {
    tabindex: row.removedSpec.handled ? undefined : 0,
    'aria-label': `${row.removedSpec.snapshot?.variant?.variantLabel || row.skuId}，${removedSpecMessage(row.removedSpec)}`,
  };
}

export function historicalSpecPrice(value?: number | string | null, task?: CatalogSpecTask): string {
  const placeholder = task?.snapshot?.deletedDraft ? '-' : '—';
  return value == null || value === '' ? placeholder : Number(value).toFixed(2);
}

export function historicalSpecCoefficient(value?: number | string | null, task?: CatalogSpecTask): string {
  const placeholder = task?.snapshot?.deletedDraft ? '-' : '—';
  return value == null || value === '' ? placeholder : Number(value).toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}
