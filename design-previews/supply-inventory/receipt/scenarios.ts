import { providerKey, type ReceiptDraft } from './locations'
export const scenarios=[
  {id:'supplier-here',label:'供应商供货并存放'},
  {id:'tenant-here',label:'租户供货并存放'},
  {id:'warehouse',label:'装点猫仓库'},
  {id:'store',label:'装点猫门店'},
  {id:'tenant',label:'租户门店'},
  {id:'supplier',label:'供应商存放地'},
  {id:'tenant-other',label:'租户其他地址'},
  {id:'supplier-other',label:'供应商其他地址'},
]
export function example(key:string,parts:boolean):Partial<ReceiptDraft> {
  const factory=parts?'泉州五金厂':'福建石材厂'
  const own={purchase:'已购买' as const,quantity:parts?6:3}
  const reserved={purchase:'未购买' as const,provider:providerKey('供应商',factory),quantity:parts?10:5}
  switch(key) {
    case 'supplier-here':return {...reserved,place:'供应商',organisation:factory,site:factory+'仓库'}
    case 'tenant-here':return {...reserved,provider:providerKey('租户','悦居家居'),
      place:'租户',organisation:'悦居家居',site:'泉州东海店'}
    case 'warehouse':return {...own,place:'装点猫仓库',site:'装点猫中心仓'}
    case 'store':return {...own,place:'装点猫门店',site:'泉州旗舰店'}
    case 'tenant':return {...own,place:'租户',organisation:'悦居家居',site:'泉州东海店'}
    case 'supplier':return {...own,place:'供应商',organisation:factory,site:factory+'仓库',note:'已买入，暂存厂内'}
    case 'tenant-other':return {...reserved,place:'租户',organisation:'悦居家居',site:'其他',
      regionCode:'350503',street:'东海街道海棠路 18 号悦居展厅 1 层'}
    case 'supplier-other':return {...reserved,place:'供应商',organisation:factory,site:'其他',
      regionCode:'350583',street:'水头镇滨海工业区 6 号楼 2 层'}
    default:return {}
  }
}
