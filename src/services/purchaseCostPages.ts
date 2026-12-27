// One definition for the navigation tree, assignable functions and route metadata.
export const purchaseCostPages = [
  { kind: 'finished', key: 'finished-stock-cost', label: '成品现货成本价管理' },
  { kind: 'accessory', key: 'accessory-cost', label: '配件成本价管理' },
  { kind: 'slab', key: 'slab-cost', label: '大板成本价管理' },
] as const;

export type CostKind = (typeof purchaseCostPages)[number]['kind'];

export const costLinks = purchaseCostPages.map(({ kind, key, label }) => ({
  kind, label, path: '/supply-chain/' + key, permissionPrefix: 'supply-chain.' + key,
}));
