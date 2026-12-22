// Stable grouping for the order list and checkout. Never reorder the submitted lines.
export function orderLineGroup(sourceType: string | null | undefined, manualEntry: boolean) {
  if (manualEntry) return 2;
  if (sourceType === 'service') return 3;
  return sourceType === 'accessory' ? 1 : 0;
}
