import type { Receipt } from './locations'
import type { Sku } from './stock'
import type { InventoryLine } from '@/services/supplyInventory'

export type Destination=Pick<Receipt,'ref'|'place'|'organisation'|'site'|'address'>
export type LocationReceipt=Pick<Receipt,'purchase'|'provider'|'quantity'|'note'> & {warehouse:string}
export type Inbound=Receipt | LocationReceipt

export function siteName(p:Sku, target:Destination) {
  const existing=p.warehouses.find(name=>p.sites[name].ref===target.ref)
  if (existing) return existing
  const label=target.site
  let name=label
  for(let i=2;p.sites[name];i++) name=label+' '+i
  return name
}

export function receiptLine(product:Sku,line:Inbound):InventoryLine {
  const siteRef='warehouse' in line ? product.sites[line.warehouse].ref : line.ref
  return {siteRef, purchased:line.purchase==='已购买', providerKey:line.provider,quantity:line.quantity,note:line.note}
}
