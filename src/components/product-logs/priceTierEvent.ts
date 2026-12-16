type Operation = {
  operationType: string;
  operationSource: string;
  operationSummary: string;
  changeDetails?: string;
};

type Tier = {
  storeLevelId: number;
  storeLevelName: string;
  skuId?: number;
  priceSource?: string;
  priceCoefficient?: number | null;
  price?: number | null;
};

// Only the operations pricing synchronizer records a whole level appearing/disappearing.
// A blank price is still a present level. Incomplete history keeps its original presentation.
export function priceTierEvent(log: Operation) {
  if (log.operationType !== 'PRICE_UPDATE' || log.operationSource !== 'MANUAL' || !log.changeDetails) return;
  try {
    const changes = JSON.parse(log.changeDetails);
    const slab = !!changes['价格层级'];
    const change = slab ? changes['价格层级'] : changes['层级价格'];
    if (!Array.isArray(change?.before) || !Array.isArray(change?.after)) return;
    const before: Tier[] = change.before;
    const after: Tier[] = change.after;
    if (before.length === after.length) return;
    const added = before.length === 0;
    const remaining = new Set(after.map((tier) => tier.storeLevelId));
    const affected = added ? after : before.filter((tier) => !remaining.has(tier.storeLevelId));
    const first = affected[0];
    if (typeof first?.storeLevelName !== 'string' || !first.storeLevelName.trim() || first.storeLevelId == null) return;
    if (!affected.every((tier) =>
      tier.storeLevelId === first.storeLevelId && tier.storeLevelName === first.storeLevelName &&
      (tier.priceSource === 'auto' || tier.priceSource === 'manual') && 'priceCoefficient' in tier && 'price' in tier,
    )) return;
    if (slab) {
      if (Object.keys(changes).length !== 1 || affected.length !== 1) return;
    } else {
      const fields = ['销售规格', '层级价格', '指导价', '规格维度', '销售属性名称', '字段顺序'];
      const order = changes['字段顺序'];
      if (order && JSON.stringify(order.before) !== JSON.stringify(order.after)) return;
      if (Object.keys(changes).some((key) => !fields.includes(key))) return;
      const variants = changes['销售规格'];
      if (!Array.isArray(variants?.before) || !Array.isArray(variants?.after) ||
          variants.before.length !== affected.length || JSON.stringify(variants.before) !== JSON.stringify(variants.after)) return;
      const skus = new Set(affected.map((tier) => tier.skuId));
      if (skus.size !== affected.length || skus.has(undefined) ||
          !variants.before.every((row: { skuId: number }) => skus.has(row.skuId))) return;
    }
    const unchanged = before.filter((tier) => tier.storeLevelId !== first.storeLevelId);
    if (!added && JSON.stringify(unchanged) !== JSON.stringify(after)) return;
    const action = added ? '新增价格层级' : '移除价格层级';
    const summary = `${action}「${first.storeLevelName}」`;
    if (![summary, slab ? action : '修改价格'].includes(log.operationSummary)) return;
    return { added, summary, id: first.storeLevelId };
  } catch {
    return;
  }
}
