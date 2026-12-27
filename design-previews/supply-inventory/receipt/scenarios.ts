import { providerKey, type ReceiptDraft } from './locations'
export const scenarios=[
  {id:'supplier-here',label:'供应商供货并存放'},
  {id:'tenant-here',label:'城市合伙人门店'},
  {id:'tenant-furniture',label:'成品现货供应商'},
  {id:'tenant-slab',label:'大板供应商'},
  {id:'separate',label:'分开选择供货与存放单位'},
  {id:'warehouse',label:'装点猫仓库'},
  {id:'store',label:'装点猫门店'},
  {id:'tenant',label:'租户门店'},
  {id:'supplier',label:'供应商存放地'},
  {id:'tenant-other',label:'租户其他地址'},
  {id:'supplier-other',label:'供应商其他地址'},
]
export function example(key:string,parts:boolean):Partial<ReceiptDraft> {
  const factory=parts?'泉州五金厂':'福建石材厂'
  const supplier=providerKey('供应商',factory)
  const store=providerKey('租户','悦居家居')
  const furniture=providerKey('租户','森木家具')
  const slab=providerKey('租户','南安石业')
  const own={purchase:'已购买' as const,quantity:parts?6:3}
  const reserved={purchase:'未购买' as const,provider:supplier,place:'供应商' as const,quantity:parts?10:5}
  switch(key) {
    case 'supplier-here':return {...reserved,organisation:supplier,site:factory+'仓库'}
    case 'tenant-here':return {...reserved,provider:store,organisation:store,site:'泉州东海店'}
    case 'tenant-furniture':return {...reserved,provider:furniture,organisation:furniture,site:parts?'晋江配件库':'南安成品仓'}
    case 'tenant-slab':return {...reserved,provider:slab,organisation:slab,site:'水头一号仓'}
    case 'separate':return {...reserved,provider:slab,organisation:store,site:'晋江万达店'}
    case 'manual':return {purchase:'未购买',provider:supplier,place:'供应商',organisation:supplier,site:'其他'}
    case 'unpaid-warehouse':return {purchase:'未购买',place:'装点猫仓库',site:'装点猫中心仓'}
    case 'warehouse':return {...own,place:'装点猫仓库',site:'装点猫中心仓'}
    case 'store':return {...own,place:'装点猫门店',site:'泉州旗舰店'}
    case 'tenant':return {...own,place:'供应商',organisation:store,site:'泉州东海店'}
    case 'supplier':return {...own,place:'供应商',organisation:supplier,site:factory+'仓库',note:'已买入，暂存厂内'}
    case 'tenant-other':return {...reserved,organisation:store,site:'其他',
      regionCode:'350503',street:'东海街道海棠路 18 号悦居展厅 1 层'}
    case 'supplier-other':return {...reserved,organisation:supplier,site:'其他',
      regionCode:'350583',street:'水头镇滨海工业区 6 号楼 2 层'}
    default:return {}
  }
}
