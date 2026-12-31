export const inventoryLinks = ([
  { kind: 'finished', module: 'finished-stock-inventory', label: '成品现货库存管理' },
  { kind: 'accessory', module: 'accessory-inventory', label: '配件库存管理' },
] as const).map(({kind, module, label}) => ({
  kind, label, path: '/supply-chain/' + module, permissionPrefix: 'supply-chain.' + module,
}));
export type InventoryKind = (typeof inventoryLinks)[number]['kind'];
