import { available, count, locked, unheld, type Sku } from './model'

export type Balance = { total: number; locked: number; available: number }
export type Position = Balance & { key: string; warehouse: string; owner: string }
export type Staff = { name: string; phone: string }
export type Hold = { number: string; position: Position; responsible: Staff; quantity: number }
export type Detail = {
  product: Sku; balance: Balance; positions: Position[]; orders: Hold[]
}

// These local fixtures describe warehouses and order owners only. No customer data.
export const addresses: Record<string, string> = {
  '装点猫中心仓': '福建省泉州市晋江市内坑镇锦程物流园 2 号库',
  '福建石材厂仓库': '福建省泉州市南安市水头镇海禾石材园 6 号库',
  '泉州五金厂仓库': '福建省泉州市丰泽区东海街道启星工业园 3 栋',
  '安溪家具厂仓库': '福建省泉州市安溪县尚卿乡青禾家居园 1 号库',
}
const staff: Staff[] = [
  { name: '陈雨晴', phone: '10000002816' },
  { name: '吴志远', phone: '10000003592' },
  { name: '林晓岚', phone: '10000007653' },
]
export const phoneText = (phone: string) => phone.replace(/^(\d{3})(\d{4})(\d{4})$/, '$1 $2 $3')

export function describe(p: Sku): Detail {
  const positions: Position[] = []
  const orders: Hold[] = []
  // A bin has a stable index even if a different bin is received into or emptied.
  p.bins.forEach((bin,index) => {
    if (!bin.quantity) return
    const { warehouse, owner } = bin
    const held = bin.locked ?? 0
    const position = { key: String(index), warehouse, owner,
      total: bin.quantity, locked: held, available: unheld(bin) }
    positions.push(position)
    if (!held) return
    // One SKU spans several order pages so the preview can preserve a real page position.
    const pieces = p.id==='P200406' ? Array<number>(held).fill(1) : held > 3 ? [Math.ceil(held * 0.6), Math.floor(held * 0.4)] : [held]
    pieces.forEach((quantity,i) => {
      const seed = Number(p.id.slice(1))
      const serial = index * 2 + i
      const second = 1798253400 - (seed % 1000) * 67 - serial * 1381
      const number = 'XS' + second + String((seed * 23 + serial * 113) % 1000).padStart(3,'0')
      const responsible = p.id === 'P200381' ? { name: '郭宁', phone: '' } : staff[(index + i) % staff.length]
      orders.push({ number, quantity, position, responsible })
    })
  })
  return { product: p, balance: { total: count(p), locked: locked(p), available: available(p) },
    positions, orders }
}
