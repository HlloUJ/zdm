import { count, unheld, type Bin, type SiteMovement, type Sku } from './stock'
import { ensureSite, siteName, validDestination, type Destination } from './receive'
import type { Position } from './detail'

// Keep the supplying party and the purchase state when moving a single balance.
export function transferLimit(p:Sku, source:Position) {
  const bin=p.bins[Number(source.key)]
  if (!bin || bin.warehouse!==source.warehouse || bin.stockType!==source.stockType ||
      bin.provider!==source.provider) return 0
  return unheld(bin)
}

export function transferPreview(p:Sku, source:Position, target:Destination, amount:number) {
  if (!Number.isSafeInteger(amount) || amount<=0 || amount>transferLimit(p,source)) return
  const name=siteName(p,target)
  if (!name || !validDestination(target) || name===source.warehouse) return
  const site=(name:string,delta:number)=>{
    const before=count(p,bin=>bin.warehouse===name)
    return {name,before,after:before+delta}
  }
  return [site(source.warehouse,-amount),site(name,amount)]
}

export function transferStock(p:Sku, source:Position, target:Destination, amount:number, note:string) {
  const preview=transferPreview(p,source,target,amount)
  if (!preview) return false
  const [from,to]=preview
  const outgoing=p.bins[Number(source.key)]
  ensureSite(p,target)
  const incoming=p.bins.find(bin=>bin.warehouse===to.name &&
    bin.stockType===outgoing.stockType && bin.provider===outgoing.provider)!
  // Keep both legs in a single movement, even across page boundaries or simultaneous transfers.
  const total=count(p)
  const time=new Date().toLocaleString('zh-CN',{hour12:false})
  function entry(bin:Bin,site:typeof from,delta:number):SiteMovement {
    const {warehouse,stockType,provider,quantity}=bin
    return {warehouse,siteBefore:site.before,siteAfter:site.after,
      changes:[{stockType,provider,delta,before:quantity,after:quantity+delta}]}
  }
  const debit=entry(outgoing,from,-amount)
  const credit=entry(incoming,to,amount)
  outgoing.quantity-=amount
  incoming.quantity+=amount
  p.history.unshift({action:'调拨',from:debit,to:credit,totalBefore:total,totalAfter:total,
    time,by:'林晓',note:note.trim()})
  return true
}
