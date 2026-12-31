import { lookup, sourceAddress, type Receipt } from '../receipt/locations'
import { count, external, own, save, type Sku } from './stock'

// The supply party and the place holding the goods are independent. Reuse the
// original warehouse names so subsequent receipts join the opening balances.
export type Destination=Pick<Receipt,'place'|'organisation'|'site'|'address'>
// A registered site can receive stock before its address is entered at the source.
export function validDestination(target:Destination) {
  return !!target.site && (!!target.address || sourceAddress(target)!==undefined)
}
export function siteName(p:Sku, receipt:Destination) {
  const unit=lookup(receipt.organisation)
  const {site,address}=receipt
  if (!unit || site.startsWith(unit.name)) return site
  const label=unit.name+' · '+site
  if (site!=='其他') return label
  let name=label
  for (let i=2; p.sites[name] && p.sites[name].address!==address; i++) {
    name=label+' '+i
  }
  return name
}

// Append only. Existing locked orders and their links use stable bin indices.
export function ensureSite(p:Sku, destination:Destination) {
  const warehouse=siteName(p,destination)
  const {place,organisation,site,address}=destination
  // Catalogued sites keep only their identity. Historical free-form sites carry their address.
  p.sites[warehouse]=sourceAddress(destination)===undefined
    ? {place,organisation,site,address}
    : {place,organisation,site}
  if (!p.warehouses.includes(warehouse)) {
    p.warehouses.push(warehouse)
    p.bins.push({warehouse,stockType:own,provider:'',quantity:0,locked:0})
    for (const name of p.providers) {
      p.bins.push({warehouse,stockType:external,provider:name,quantity:0,locked:0})
    }
  }
  return warehouse
}

// A newly selected supplier or tenant is available for both receipts and purchase changes.
export function ensureProvider(p:Sku, provider:string, key:string) {
  p.providerKeys[provider]=key
  if (p.providers.includes(provider)) return
  p.providers.push(provider)
  for (const place of p.warehouses) {
    p.bins.push({warehouse:place,stockType:external,provider,quantity:0,locked:0})
  }
}

export type LocationReceipt=Pick<Receipt,'purchase'|'provider'|'quantity'|'note'> & {warehouse:string}

export type Inbound=Receipt | LocationReceipt

// Simulate one confirmation. Only publish the balances and site history once every row succeeds.
export function saveReceipts(p:Sku, receipts:Inbound[]) {
  const next:Sku={...p,sites:{...p.sites},warehouses:[...p.warehouses],providers:[...p.providers],
    providerKeys:{...p.providerKeys},bins:p.bins.map(bin=>({...bin})),history:[...p.history]}
  const seen=new Set<string>()
  for(const receipt of receipts) {
    const change=saveReceipt(next,receipt)
    if(!change || change.action!=='入库') return
    const key=JSON.stringify([change.warehouse,receipt.purchase,receipt.provider])
    if(seen.has(key)) return
    seen.add(key)
  }
  if (!seen.size) return
  Object.assign(p,next)
  return next.history[0]
}

export function saveReceipt(p:Sku, receipt:Inbound) {
  const {purchase,quantity,note}=receipt
  const provider=purchase==='未购买'?lookup(receipt.provider)?.name:''
  if (provider===undefined || !Number.isSafeInteger(quantity) || quantity<=0 || !Number.isSafeInteger(count(p)+quantity)) return

  // A card identifies the existing site, even for a custom address or a different supplier.
  let warehouse:string
  if ('warehouse' in receipt) {
    if (!p.warehouses.includes(receipt.warehouse)) return
    warehouse=receipt.warehouse
  } else {
    if (!validDestination(receipt) || (receipt.place==='供应商' && !lookup(receipt.organisation))) return
    warehouse=ensureSite(p,receipt)
  }
  if (provider) ensureProvider(p, provider, receipt.provider)
  const source=p.bins.find(b=>b.warehouse===warehouse && b.provider===provider)!
  return save(p,{action:'入库',source,amount:quantity},note)
}
