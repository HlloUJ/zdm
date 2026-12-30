import type { InjectionKey, Ref } from 'vue'
import type { Action, Allocation, InventoryLine, InventoryProduct, InventorySite, Snapshot } from '@/services/supplyInventory'
import type { InventoryKind } from '@/services/supplyInventoryPages'
import { buildDirectory } from './locations'

export const own = '已购买'
export const external = '未购买'
export const stockTypes = [own, external] as const
export type StockType = typeof stockTypes[number]
export type Operation = Exclude<Action,'调拨'>
export type Bin = {
  id:number; warehouse:string; stockType:StockType; provider:string; providerKey:string; quantity:number; locked:number
}
export type StorageSite = Omit<InventorySite,'name'|'custodian'> & {organisation:string;site:string}
export type Sku = {
  id:string; name:string; spec:string; unit:string; kind:InventoryKind; image:string; revision:number
  productId:string; specId:string; warehouses:string[]; bins:Bin[]; holds:Allocation[]
  sites:Record<string,StorageSite>; directory:ReturnType<typeof buildDirectory>
}
export type InventoryContext = {
  can:(permission:string)=>boolean
  saving:Ref<boolean>
  save:(sku:Sku, action:Action, lines:InventoryLine[])=>Promise<boolean>
}
export const inventoryKey:InjectionKey<InventoryContext>=Symbol('supply-inventory')

export function toSku(data:Snapshot, product:InventoryProduct, kind:InventoryKind):Sku {
  const sites: Record<string,StorageSite> = Object.create(null)
  const directory = buildDirectory(data.directory)
  const warehouses:string[]=[]
  const bins:Bin[]=[]
  const names = new Map<string,string>()
  for (const b of data.balances) {
    if (b.skuId !== product.id) continue
    const site=directory.byRef.get(b.site.ref) ?? b.site
    let name=names.get(site.ref)
    if (!name) {
      name=site.name
      for (let i=2; sites[name]; i++) name=site.name+' '+i
      names.set(site.ref,name)
      warehouses.push(name)
      sites[name]={...site,organisation:site.custodian,site:site.name}
    }
    bins.push({id:b.id,warehouse:name,stockType:b.providerKey?external:own,provider:b.provider,
      providerKey:b.providerKey,quantity:b.quantity,locked:b.locked})
  }
  return { id:String(product.id), specId:String(product.id), productId:String(product.productId),
    name:product.name, spec:product.label, revision:product.revision, kind, unit:'件',
    image:product.photo ? data.photos[product.photo] ?? '' : '', sites, warehouses, bins, directory, holds:data.holds }
}
export const count = (p:Sku, where:(b:Bin)=>boolean = () => true) =>
  p.bins.reduce((sum,b)=>sum+(where(b)?b.quantity:0),0)
export const locked = (p:Sku) => p.bins.reduce((sum,b)=>sum+b.locked,0)
export const available = (p:Sku) => count(p)-locked(p)
export const unheld = (bin:Bin) => bin.quantity-bin.locked
export function breakdown(p:Sku,field:'total'|'locked'|'available') {
  return stockTypes.map(type=>{
    const value=p.bins.reduce((n,b)=>b.stockType!==type ? n : n+(
      field==='total'?b.quantity:field==='locked'?b.locked:unheld(b)
    ),0)
    return type+' '+value
  }).join('　')
}
// A zero count does not remove the location or its outstanding order reservations.
export const positions = (p:Sku) =>
  p.warehouses.flatMap(place=>p.bins.filter(bin=>bin.warehouse===place && (bin.quantity>0 || bin.locked>0)))
