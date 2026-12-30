import { available, count, locked, unheld, positions as stockPositions, type Bin, type Sku, type StorageSite } from './stock'

export type Balance = { total: number; locked: number; available: number }
export type Position = Balance & StorageSite & Pick<Bin, 'warehouse'|'stockType'|'provider'> & {
  key: string; address: string; providerKey?: string
}
export type Staff = { name: string; phone: string }
export type Hold = { key: string; number: string; store: string; position: Position; responsible: Staff; quantity: number }
export type Detail = {
  product: Sku; balance: Balance; positions: Position[]; orders: Hold[]
}
export const phoneText = (phone: string) => phone.replace(/^(\d{3})(\d{4})(\d{4})$/, '$1 $2 $3')

export function describe(p:Sku):Detail {
  const positions = stockPositions(p).map(bin=>({
    ...p.sites[bin.warehouse]!, key:String(p.bins.indexOf(bin)), warehouse:bin.warehouse,
    provider:bin.provider, providerKey:bin.providerKey, stockType:bin.stockType,
    total:bin.quantity, locked:bin.locked, available:unheld(bin),
  }))
  const orders = p.holds.flatMap(hold=>{
    const position = positions.find(row=>p.bins[Number(row.key)]?.id===hold.balanceId)
    return position ? [{key:hold.balanceId+'/'+hold.number,position,number:hold.number,store:hold.store,quantity:hold.quantity,
      responsible:{name:hold.responsible,phone:hold.phone}}] : []
  })
  return {product:p,balance:{total:count(p),locked:locked(p),available:available(p)},positions,orders}
}
