import { count, unheld, type Sku } from './stock'
import { siteName, type Destination } from './receive'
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
  if (!name || !p.directory.byRef.has(target.ref) || name===source.warehouse) return
  const site=(name:string,delta:number)=>{
    const before=count(p,bin=>bin.warehouse===name)
    return {name,before,after:before+delta}
  }
  return [site(source.warehouse,-amount),site(name,amount)]
}
