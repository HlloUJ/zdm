import { lookup } from '../receipt/locations'
import { reservations, type Position } from '../simple/detail'
import { ensureProvider } from '../simple/receive'
import { own, save, unheld, type Bin, type Sku } from '../simple/stock'

// Keep the order number, store and owner for every reserved unit, even on a partial change.
function moveReservations(product: Sku, from: Bin, to: Bin, quantity: number) {
  if (!quantity) return
  const source = reservations(product, from).map(item => ({ ...item }))
  const target = reservations(product, to).map(item => ({ ...item }))
  let left = quantity
  for (const item of source) {
    const moved = Math.min(left, item.quantity)
    const match = target.find(row => row.origin === item.origin && row.part === item.part)
    if (match) match.quantity += moved
    else target.push({ ...item, quantity: moved })
    item.quantity -= moved
    left -= moved
    if (!left) break
  }
  from.reservations = source.filter(row => row.quantity > 0)
  to.reservations = target
  from.locked -= quantity
  to.locked += quantity
}

export function changePurchase(product: Sku, row: Position, amount: number, key: string, note: string) {
  const source = product.bins[Number(row.key)]
  if (!source || source.warehouse !== row.warehouse || source.stockType !== row.stockType ||
      source.provider !== row.provider || !Number.isSafeInteger(amount) || amount < 1 || amount > source.quantity) return

  const provider = source.stockType === own ? lookup(key)?.name : ''
  if (provider === undefined) return
  if (provider) ensureProvider(product, provider, key)
  const target = product.bins.find(bin => bin.warehouse === source.warehouse &&
    bin.stockType !== source.stockType && bin.provider === provider)
  if (!target) return

  // Exhaust the unreserved balance first. A full change carries all existing reservations.
  const reserved = amount === source.quantity ? source.locked : Math.max(0, amount - Math.max(0, unheld(source)))
  const change = save(product, { action: '购买变更', source, amount, toProvider: provider, includeLocked: true }, note)
  if (change) moveReservations(product, source, target, reserved)
  return change
}
