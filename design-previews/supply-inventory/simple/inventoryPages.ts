// Local fragment links keep the offline preview independent of the admin router.
export const inventoryPages = [
  { path: '#finished', kind: '成品现货', label: '成品现货库存管理' },
  { path: '#parts', kind: '配件', label: '配件库存管理' },
] as const

export const pageFor = (path: string) => inventoryPages.find(item => item.path === path) ?? inventoryPages[0]
