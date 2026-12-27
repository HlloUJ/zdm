import { addresses } from '../simple/detail'

export const purchaseStates=['已购买','未购买'] as const
export const places=['装点猫仓库','装点猫门店','供应商'] as const
export type Place=typeof places[number]
export type Purchase=typeof purchaseStates[number]
export interface ReceiptDraft {
  purchase:Purchase|''
  provider:string
  place:Place|''
  organisation:string
  site:string
  regionCode:string
  street:string
  quantity:number|string|undefined
  note:string
}
export type Receipt={
  purchase:Purchase; provider:string; place:Place; organisation:string
  site:string; address:string; quantity:number; note:string
}
export function blank():ReceiptDraft {
  return { purchase:'',provider:'',place:'',organisation:'',site:'',regionCode:'',street:'',quantity:undefined,note:'' }
}

// Site names and addresses are offline fixtures. The custodian and seller may differ.
type Sites=Record<string,string>
export const ownSites:Record<Exclude<Place,'供应商'>,Sites>={
  装点猫仓库:{
    装点猫中心仓:addresses['装点猫中心仓'],
    厦门周转仓:'福建省厦门市集美区后溪镇锦兴物流园 A 区 8 号库',
  },
  装点猫门店:{
    泉州旗舰店:addresses['泉州旗舰店'],
    厦门湖里店:'福建省厦门市湖里区金山街道湖映家居馆 2 层 203 室',
  },
}

export const directories=['供应商','租户'] as const
export type Directory=typeof directories[number]
type TenantType='城市合伙人门店'|'成品现货供应商'|'大板供应商'
type Organisation={name:string;sites:Sites} & (
  {kind:'供应商';tenantType?:never} | {kind:'租户';tenantType:TenantType}
)
// The same directory serves both roles, with distinct keys even for names shared by the two tabs.
const directory:Organisation[]=[
  {kind:'供应商',name:'福建石材厂',sites:{
    福建石材厂仓库:addresses['福建石材厂仓库'],
    水头成品库:'福建省泉州市南安市水头镇滨海石材园 8 号成品库',
  }},
  {kind:'供应商',name:'泉州五金厂',sites:{
    泉州五金厂仓库:addresses['泉州五金厂仓库'],
    洛江配件库:'福建省泉州市洛江区双阳街道明辉工业园 5 栋',
  }},
  {kind:'供应商',name:'安溪家具厂',sites:{
    安溪家具厂仓库:addresses['安溪家具厂仓库'],
    安溪组装车间:'福建省泉州市安溪县城厢镇溪畔工业园 4 栋',
  }},
  {kind:'租户',name:'悦居家居',tenantType:'城市合伙人门店',sites:{
    晋江万达店:'福建省泉州市晋江市梅岭街道万达商圈星悦家居馆 1 层',
    泉州东海店:'福建省泉州市丰泽区东海街道和景家居广场 2 层 206 室',
  }},
  {kind:'租户',name:'森木家具',tenantType:'成品现货供应商',sites:{
    南安成品仓:'福建省泉州市南安市霞美镇家具产业园 3 栋 1 层',
    晋江配件库:'福建省泉州市晋江市磁灶镇陶瓷城南路 26 号 2 号库',
  }},
  {kind:'租户',name:'南安石业',tenantType:'大板供应商',sites:{
    水头一号仓:'福建省泉州市南安市水头镇石材大道 28 号 1 号仓',
    石井加工厂:'福建省泉州市南安市石井镇滨海工业区 12 栋',
  }},
  {kind:'租户',name:'栖木生活',tenantType:'城市合伙人门店',sites:{
    福州鼓楼店:'福建省福州市鼓楼区梧桐里 8 号',
    厦门集美店:'福建省厦门市集美区杏林街道栖木展厅 3 层',
  }},
]
export const providerKey=(kind:Directory,name:string)=>kind+'/'+name
export const organisations=directory.map(item=>({
  ...item,key:providerKey(item.kind,item.name),
  label:item.name+'（'+(item.tenantType??item.kind)+'）',
  siteTitle:item.tenantType==='城市合伙人门店'?'门店':'货物存放地',
}))
export const lookup=(key:string)=>organisations.find(item=>item.key===key)
export const asOptions=(values:string[])=>values.map(value=>({label:value,value}))
