import type { Sku as Sample } from './model'
import type { Receipt } from '../receipt/locations'

export const own = '装点猫自有'
export const external = '非装点猫自有'
export const stockTypes = [own, external] as const
export type StockType = typeof stockTypes[number]
export type Operation = '入库' | '出库' | '盘点' | '购买变更'
export type Reservation = { origin: number; part: number; quantity: number }
export type Bin = {
  reservations?: Reservation[]
  warehouse:string; stockType:StockType; provider:string; quantity:number; locked:number
}
export type StorageSite = Pick<Receipt,'place'> & Partial<Pick<Receipt,'organisation'|'site'|'address'>>
export type Sku = Pick<Sample, 'id'|'name'|'spec'|'unit'|'kind'|'image'> & {
  productId:string; specId:string; warehouses:string[]; providers:string[]; bins:Bin[]; history:Change[]
  sites:Record<string,StorageSite>
  providerKeys:Record<string,string>
}
type Line = Pick<Bin,'stockType'|'provider'> & {before:number; after:number; delta:number}
export type SiteMovement = {
  warehouse:string; changes:Line[]; siteBefore:number; siteAfter:number
}
type Movement = SiteMovement & {
  action:Operation; totalBefore:number; totalAfter:number
}
type Transfer = {
  action:'调拨'; from:SiteMovement; to:SiteMovement; totalBefore:number; totalAfter:number
}
export type Change = (Movement | Transfer) & { time:string; note:string; by:string }

// Reuse the product photos and opening balances only. Each position has an independent
// balance for self-owned stock and for each partner's stock under our control.
export function initialise(sample:Sample & {productId:string;specId:string}, holds:number[]):Sku {
  const { id,name,spec,unit,kind,image,productId,specId,supplier } = sample
  const warehouses = [...sample.warehouses,'泉州旗舰店']
  const providers = [supplier,'悦居家居合作店']
  const [home,stored,supplied] = holds
  const inStore = (id==='C100826' || id==='P200406') ? 2 : 0
  const bins:Bin[] = []
  function add(site:number,provider:string,quantity=0,locked=0) {
    if (quantity<0 || locked<0) throw new Error('模拟库存数量不能为负 '+id)
    bins.push({warehouse:warehouses[site],stockType:provider?external:own,provider,quantity,locked})
  }
  add(0,'',sample.bins[0].quantity-inStore,home)
  add(0,supplier)
  add(1,'',sample.bins[2].quantity,stored)
  add(1,supplier,sample.bins[3].quantity,supplied)
  add(2,'',inStore)
  add(2,supplier)
  warehouses.forEach((_,i)=>add(i,providers[1]))
  // Classify by custody, never by purchase status or the name of the supplier.
  const sites:Sku['sites']={
    [warehouses[0]]:{place:'装点猫仓库'},
    [warehouses[1]]:{place:'供应商'},
    [warehouses[2]]:{place:'装点猫门店'},
  }
  return {id,name,spec,unit,kind,image,productId,specId,warehouses,providers,bins,history:[],sites,providerKeys:{}}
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

export type Request = {action:Operation; source:Bin; amount:number; toProvider?:string; includeLocked?:boolean}
export function preview(p:Sku, {action,source,amount,toProvider,includeLocked}:Request):Movement|null {
  if (!p.bins.includes(source) || !Number.isSafeInteger(amount)) return null
  if (action==='盘点') {
    if (amount<0) return null
  } else {
    const limit = action==='购买变更' && includeLocked ? source.quantity : unheld(source)
    if (amount<=0 || (action!=='入库' && amount>limit)) return null
  }
  const warehouse=source.warehouse
  const line=(b:Bin,delta:number)=>({
    stockType:b.stockType,provider:b.provider,before:b.quantity,after:b.quantity+delta,delta,
  })
  // A count is the physical quantity of this balance, including its held stock.
  const difference=action==='盘点' ? amount-source.quantity : action==='入库' ? amount : -amount
  const changes=[line(source,difference)]
  if (action==='购买变更') {
    const target=p.bins.find(b=>b.warehouse===warehouse && b.stockType!==source.stockType
      && b.provider===(source.stockType===own ? toProvider : ''))
    if (!target) return null
    changes.push(line(target,amount))
  }
  const delta=changes.reduce((sum,part)=>sum+part.delta,0)
  const siteBefore=count(p,b=>b.warehouse===warehouse),totalBefore=count(p)
  if (!Number.isSafeInteger(totalBefore+delta)) return null
  return { action,warehouse,changes,siteBefore,siteAfter:siteBefore+delta,totalBefore,totalAfter:totalBefore+delta }
}

// Validate again on confirmation. A type change writes one record with two balanced lines.
export function save(p:Sku,request:Request,note:string):Change|undefined {
  const draft=preview(p,request)
  if (!draft) return
  for (const part of draft.changes) {
    const bin=p.bins.find(b=>b.warehouse===draft.warehouse && b.stockType===part.stockType && b.provider===part.provider)!
    bin.quantity=part.after
  }
  const time=new Date().toLocaleString('zh-CN',{hour12:false})
  const record={...draft,note:note.trim(),time,by:'林晓'}
  p.history.unshift(record)
  return record
}
