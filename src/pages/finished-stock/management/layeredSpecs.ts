import type { FinishedSpecDimension } from '@/services/finishedProducts';

export function copySpecDimensions(dimensions: FinishedSpecDimension[] = []): FinishedSpecDimension[] {
  return dimensions.map((dimension) => ({ ...dimension, values: [...dimension.values] }));
}

export function layeredCellKey(row: Record<string, unknown>, field: string) {
  const id = (row.specGroupIds as Record<string, string> | undefined)?.[field];
  return id ? 'group:' + id : 'value:' + String(row[field] ?? '');
}

export function orderLayeredRows<T extends Record<string, unknown>>(
  rows: T[],
  dimensions: FinishedSpecDimension[],
): T[] {
  const ordering = dimensions.map((dimension) => {
    const byGroup = new Map<string, number>();
    for (const row of rows) {
      const key = layeredCellKey(row, dimension.key);
      if (!byGroup.has(key)) byGroup.set(key, byGroup.size);
    }
    return { dimension, byGroup: [...byGroup.keys()].some((key) => key.startsWith('group:')) ? byGroup : undefined };
  });
  return [...rows].sort((left, right) => {
    for (const { dimension, byGroup } of ordering) {
      const difference =
        dimension.values.indexOf(String(left[dimension.key])) - dimension.values.indexOf(String(right[dimension.key]));
      if (difference) return difference;
      if (byGroup) {
        const groupDifference = byGroup.get(layeredCellKey(left, dimension.key))!
          - byGroup.get(layeredCellKey(right, dimension.key))!;
        if (groupDifference) return groupDifference;
      }
    }
    return 0;
  });
}

export function editableSalesFields<T extends { key: string }>(fields: T[], layeredKeys: string[]): T[] {
  return fields.filter((field) => !layeredKeys.includes(field.key));
}

export function layeredCellSpan(
  values: string[][], rowIndex: number, fieldIndex: number, imageKey?: (index: number) => unknown,
) {
  if (fieldIndex < 0 || !values[rowIndex]) return {};
  const row = values[rowIndex];
  if (fieldIndex === row.length - 1) return { rowspan: 1, colspan: 1 };
  // Picture identity affects only this column. Preserve the grouping of the other attributes.
  const image = imageKey?.(rowIndex);
  const sameGroup = (candidate: number) =>
    imageKey?.(candidate) === image && row.slice(0, fieldIndex + 1).every((value, index) => values[candidate][index] === value);
  if (rowIndex > 0 && sameGroup(rowIndex - 1)) return { rowspan: 0, colspan: 0 };
  let rowspan = 1;
  while (rowIndex + rowspan < values.length && sameGroup(rowIndex + rowspan)) rowspan += 1;
  return { rowspan, colspan: 1 };
}
