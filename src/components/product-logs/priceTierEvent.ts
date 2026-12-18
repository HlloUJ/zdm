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

type AdditionSnapshot = {
  tiers: Tier[];
  costPrice?: number | null;
  guidePrice?: number | null;
  guidePriceCoefficient?: number | null;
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
    const snapshot: AdditionSnapshot | undefined = changes['新增级别价格快照']?.after;
    const fieldsInLog = Object.keys(changes).filter((key) => !(added && key === '新增级别价格快照'));
    if (slab) {
      if (fieldsInLog.length !== 1 || affected.length !== 1) return;
    } else {
      const fields = ['销售规格', '层级价格', '指导价', '规格维度', '销售属性名称', '字段顺序'];
      const order = changes['字段顺序'];
      if (order && JSON.stringify(order.before) !== JSON.stringify(order.after)) return;
      if (fieldsInLog.some((key) => !fields.includes(key))) return;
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
    const event = { added, summary, id: first.storeLevelId };
    // Historical additions lack a full snapshot. Never reconstruct them from today's prices.
    if (added && Array.isArray(snapshot?.tiers) && snapshot.tiers.every((tier) => tier?.storeLevelId != null)) {
      const target = snapshot.tiers.filter((tier) => tier.storeLevelId === event.id);
      if (target.length === affected.length && target.every((tier, index) =>
        tier.storeLevelName === first.storeLevelName && (slab || tier.skuId === affected[index].skuId))) {
        return { ...event, snapshot };
      }
    }
    return { ...event, snapshot: undefined };
  } catch {
    return;
  }
}
