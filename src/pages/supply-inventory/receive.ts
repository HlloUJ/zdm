import type { Receipt } from './locations'
import type { Sku } from './stock'
import type { InventoryLine } from '@/services/supplyInventory'

export type Destination=Pick<Receipt,'place'|'organisation'|'site'|'address'>
export type LocationReceipt=Pick<Receipt,'purchase'|'provider'|'quantity'|'note'> & {warehouse:string}
export type Inbound=Receipt | LocationReceipt

export function siteFields(product:Sku, target:Destination) {
  if (target.site==='其他') return {siteRef:'other',custodian:target.organisation,address:target.address}
  const key=(target.place==='供应商'?target.organisation:target.place)+'/'+target.site
  return {siteRef:product.directory.refs.get(key)?.ref}
}

export function siteName(p:Sku, target:Destination) {
  const ref=siteFields(p,target).siteRef
  const other=ref==='other'
  const existing=Object.entries(p.sites).find(([,s])=>other
    ? s.organisation===target.organisation && s.address===target.address : s.ref===ref)
  if (existing) return existing[0]
  const label=other ? p.directory.lookup(target.organisation)?.name+' · 其他' : target.site
  let name=label
  for(let i=2;p.sites[name];i++) name=label+' '+i
  return name
}

export function receiptLine(product:Sku,line:Inbound):InventoryLine {
  const target='warehouse' in line ? {siteRef:product.sites[line.warehouse]!.ref} : siteFields(product,line)
  return {...target, purchased:line.purchase==='已购买', providerKey:line.provider,quantity:line.quantity,note:line.note}
}
