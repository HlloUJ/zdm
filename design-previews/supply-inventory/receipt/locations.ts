import { addresses } from '../simple/detail'

export const purchaseStates=['已购买','未购买'] as const
export const places=['装点猫仓库','装点猫门店','租户','供应商'] as const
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
export const locations:Record<Place,Record<string,Sites>>={
  装点猫仓库:{
    '':{
      装点猫中心仓:addresses['装点猫中心仓'],
      厦门周转仓:'福建省厦门市集美区后溪镇锦兴物流园 A 区 8 号库',
    },
  },
  装点猫门店:{
    '':{
      泉州旗舰店:addresses['泉州旗舰店'],
      厦门湖里店:'福建省厦门市湖里区金山街道湖映家居馆 2 层 203 室',
    },
  },
  租户:{
    悦居家居:{
      晋江万达店:'福建省泉州市晋江市梅岭街道万达商圈星悦家居馆 1 层',
      泉州东海店:'福建省泉州市丰泽区东海街道和景家居广场 2 层 206 室',
    },
    栖木生活:{
      福州鼓楼店:'福建省福州市鼓楼区鼓东街道梧桐里 8 号',
      厦门集美店:'福建省厦门市集美区杏林街道栖木展厅 3 层',
    },
  },
  供应商:{
    福建石材厂:{
      福建石材厂仓库:addresses['福建石材厂仓库'],
      水头成品库:'福建省泉州市南安市水头镇滨海石材园 8 号成品库',
    },
    泉州五金厂:{
      泉州五金厂仓库:addresses['泉州五金厂仓库'],
      洛江配件库:'福建省泉州市洛江区双阳街道明辉工业园 5 栋',
    },
    安溪家具厂:{
      安溪家具厂仓库:addresses['安溪家具厂仓库'],
      安溪组装车间:'福建省泉州市安溪县城厢镇溪畔工业园 4 栋',
    },
  },
}
export const siteTitles:Record<Place,string>={
  装点猫仓库:'装点猫仓库',装点猫门店:'装点猫门店',租户:'门店',供应商:'货物存放地',
}
export const asOptions=(values:string[])=>values.map(value=>({label:value,value}))
// Prefix the selection key to distinguish tenants and suppliers with the same name.
export const providerKey=(kind:'租户'|'供应商',name:string)=>kind+'/'+name
export const providerOptions=(['供应商','租户'] as const).map(group=>({
  group,children:Object.keys(locations[group]).map(name=>({
    value:providerKey(group,name),label:name+'（'+group+'）',content:name,kind:group,
  })),
}))
export const providers=providerOptions.flatMap(group=>group.children)
export const isPartner=(p:string)=>p==='租户'||p==='供应商'
