import { computed, ref, watch } from 'vue';
import type { TableRowData } from 'tdesign-vue-next';
import type { CatalogSpecTask } from '@/services/catalogSpecChanges';
import type { FinishedSpecDimension } from '@/services/finishedProducts';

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

export function mergeRemovedSpecRows<T>(
  active: T[], removed: T[], skuId: (row: T) => number | undefined,
): T[] {
  const rows = [...active];
  for (const row of [...removed].sort((left, right) => (skuId(left) ?? 0) - (skuId(right) ?? 0))) {
    const id = skuId(row);
    const position = rows.findIndex((candidate) => (skuId(candidate) ?? 0) > (id ?? 0));
    rows.splice(position < 0 ? rows.length : position, 0, row);
  }
  return rows;
}

export function dimensionsWithRemovedSpecs(dimensions: FinishedSpecDimension[], removed: CatalogSpecTask[]) {
  if (!removed.length) return dimensions;
  const basis = dimensions.length ? dimensions : removed.find((task) => task.snapshot?.dimensions?.length)?.snapshot?.dimensions ?? [];
  return basis.map((dimension) => {
    const values = removed.map((task) => task.snapshot?.variant?.salesAttributes?.[dimension.key] ?? '').filter(Boolean);
    return { ...dimension, values: [...new Set([...dimension.values, ...values])] };
  });
}

export function removedSpecRowClass({ row }: { row: TableRowData }) {
  return row.removedSpec ? 'supplier-removed' : '';
}

export function removedSpecRowAttributes({ row }: { row: TableRowData }) {
  if (!row.removedSpec) return {};
  return {
    tabindex: row.removedSpec.handled ? undefined : 0,
    'aria-label': `${row.removedSpec.snapshot?.variant?.variantLabel || row.skuId}，供应链已删除此规格`,
  };
}

export function historicalSpecPrice(value?: number | null): string {
  return value == null ? '—' : Number(value).toFixed(2);
}

export function historicalSpecCoefficient(value?: number | null): string {
  return value == null ? '—' : Number(value).toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}
