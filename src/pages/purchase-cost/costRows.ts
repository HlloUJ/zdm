import { formatProductDateTime } from '@/utils/formatProductDateTime';
import type { CostEdit, CostPage, CostRecord } from '@/services/purchaseCosts';

export type Item = {
  id: number; productId: number; name: string; code: string; spec: string; photo?: string;
  saved: string; value: string; revision: number; actor: string; time: string;
};

function dimensions(record: CostRecord) {
  const parts = [record.lengthMm, record.widthMm, record.thicknessMm];
  return parts.some(n => n != null) ? parts.map(n => n ?? '—').join(' × ') + ' mm' : '—';
}

// A draft keeps its original version even if filtering or paging reloads newer prices.
export function toRows(page: CostPage, slab: boolean, drafts: Map<number, CostEdit>): Item[] {
  return page.records.map(record => {
    const draft = drafts.get(record.id);
    const previous = draft ? draft.previous : record.costPrice;
    const saved = previous == null ? '' : previous.toFixed(2);
    return {
      id: record.id, productId: record.productId, name: record.name, photo: page.photos[record.productId],
      code: slab ? record.serialNo || '—' : '规格ID ' + record.id,
      spec: slab ? dimensions(record) : record.label || '—',
      saved, value: draft ? draft.costPrice.toFixed(2) : saved, revision: draft?.revision ?? record.revision,
      actor: record.modifiedBy || '', time: record.modifiedAt ? formatProductDateTime(record.modifiedAt).replaceAll('/', '-') : '',
    };
  });
}

export function writeCost(item: Item, value: string, drafts: Map<number, CostEdit>) {
  item.value = value;
  if (value === item.saved || value === '') {
    drafts.delete(item.id);
    return;
  }
  drafts.set(item.id, {
    id: item.id, productId: item.productId, revision: item.revision,
    previous: item.saved === '' ? null : Number(item.saved), costPrice: Number(value),
  });
}
