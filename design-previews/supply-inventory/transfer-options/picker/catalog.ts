import type { StoreRecord } from '@/services/stores'
import type { SupplierRecord } from '@/services/suppliers'
import type { TenantRecord } from '@/services/tenants'
import type { Warehouse } from '@/services/warehouses'
import type { Choice } from './directory'

export const siteTypes=['平台仓库','合伙人门店','内部供应商','外部供应商'] as const
type SiteType=typeof siteTypes[number]
type Source =
  | ({kind:'supplyWarehouse'} & Pick<Warehouse,'status'>)
  | ({kind:'store';tenantStatus:TenantRecord['status']} & Pick<StoreRecord,'type'|'status'>)
  | ({kind:'supplier'} & Pick<SupplierRecord,'ownerScope'|'status'>)

export function classify(source?:Source):SiteType|undefined {
  if(source?.status!=='enabled') return
  if(source.kind==='supplyWarehouse') return '平台仓库'
  if(source.kind==='supplier') return source.ownerScope==='platform' ? '外部供应商' : undefined
  if(source.type==='cityPartner' && source.tenantStatus==='enabled') return '合伙人门店'
  if(source.type==='finishedSupplier') return '内部供应商'
}

// Offline metadata for 05 only. Store type is per site, supplier status applies to all its sites.
const warehouse:Source={kind:'supplyWarehouse',status:'enabled'}
const partner:Source={kind:'store',type:'cityPartner',status:'enabled',tenantStatus:'enabled'}
const finished:Source={kind:'store',type:'finishedSupplier',status:'enabled',tenantStatus:'enabled'}
const slab:Source={kind:'store',type:'slabSupplier',status:'enabled',tenantStatus:'enabled'}
const external:Source={kind:'supplier',ownerScope:'platform',status:'enabled'}
const warehouses:Record<string,Source>={装点猫中心仓:warehouse,厦门周转仓:warehouse,泉州备货仓:warehouse}
const stores:Record<string,Record<string,Source>>={
  装点猫门店:{泉州旗舰店:partner,厦门湖里店:partner},
  悦居家居:{晋江万达店:partner,泉州东海店:partner},
  栖木生活:{福州鼓楼店:partner,厦门集美店:partner},
  森木家具:{南安成品仓:finished,晋江配件库:finished},
  南安石业:{水头一号仓:slab,石井加工厂:slab},
}
const suppliers:Record<string,Source>={福建石材厂:external,泉州五金厂:external,安溪家具厂:external}

export function siteType({category,owner,target}:Choice) {
  if(category==='仓库') return classify(warehouses[target.site])
  if(category==='供应商') return classify(suppliers[owner])
  return classify(stores[owner || target.place]?.[target.site])
}
