import { available, count, locked, unheld, positions as stockPositions, type Bin, type Reservation, type Sku, type StorageSite } from './stock'

export type Balance = { total: number; locked: number; available: number }
export type Position = Balance & StorageSite & Pick<Bin, 'warehouse'|'stockType'|'provider'> & {
  key: string; address: string; providerKey?: string
}
export type Staff = { name: string; phone: string }
export type Hold = { key: string; number: string; store: string; position: Position; responsible: Staff; quantity: number }
export type Detail = {
  product: Sku; balance: Balance; positions: Position[]; orders: Hold[]
}

// Offline fixtures only. The store taking the order is independent of its shipping location.
const orderStores = ['泉州旗舰店', '厦门湖里店']
export const addresses: Record<string, string> = {
  '泉州旗舰店': '福建省泉州市丰泽区东湖街道云锦家居广场 1 层 102 室',
  '装点猫中心仓': '福建省泉州市晋江市内坑镇锦程物流园 2 号库',
  '福建石材厂仓库': '福建省泉州市南安市水头镇海禾石材园 6 号库',
  '泉州五金厂仓库': '福建省泉州市丰泽区东海街道启星工业园 3 栋',
  '安溪家具厂仓库': '福建省泉州市安溪县尚卿乡青禾家居园 1 号库',
}
// Offline contacts belong to the receiving site, independently of its suppliers and orders.
export const siteContacts: Partial<Record<string, Staff>> = {
  '装点猫中心仓': { name:'许志鹏', phone:'10000018026' },
  '厦门周转仓': { name:'周明远', phone:'10000018027' },
  '泉州旗舰店': { name:'苏雅婷', phone:'10000025316' },
  '厦门湖里店': { name:'郑文静', phone:'10000025317' },
  '福建石材厂仓库': { name:'陈建辉', phone:'10000036518' },
  '福建石材厂 · 水头成品库': { name:'黄伟', phone:'10000036519' },
  '泉州五金厂仓库': { name:'李明哲', phone:'10000041293' },
  '泉州五金厂 · 洛江配件库': { name:'王志强', phone:'10000041294' },
  '安溪家具厂仓库': { name:'张文彬', phone:'10000058036' },
  '安溪家具厂 · 安溪组装车间': { name:'郑海峰', phone:'10000058037' },
  '悦居家居 · 晋江万达店': { name:'吴敏', phone:'10000061827' },
  '悦居家居 · 泉州东海店': { name:'黄思怡', phone:'10000061828' },
  '森木家具 · 南安成品仓': { name:'林志成', phone:'10000075019' },
  '森木家具 · 晋江配件库': { name:'苏磊', phone:'10000075020' },
  '南安石业 · 水头一号仓': { name:'蔡小东', phone:'10000082280' },
  '南安石业 · 石井加工厂': { name:'林勇', phone:'10000082281' },
  '栖木生活 · 福州鼓楼店': { name:'陈美云', phone:'10000093016' },
  '栖木生活 · 厦门集美店': { name:'方晓敏', phone:'10000093017' },
}

const staff: Staff[] = [
  { name: '陈雨晴', phone: '10000002816' },
  { name: '吴志远', phone: '10000003592' },
  { name: '林晓岚', phone: '10000007653' },
]
export const phoneText = (phone: string) => phone.replace(/^(\d{3})(\d{4})(\d{4})$/, '$1 $2 $3')

// Derive the original sample identities only once a row needs them. A split preserves its order.
export function reservations(p: Sku, bin: Bin): Reservation[] {
  if (bin.reservations) return bin.reservations
  const { locked: held } = bin
  if (!held) return []
  const origin = p.bins.indexOf(bin)
  const pieces = p.id==='P200406' ? Array<number>(held).fill(1) : held > 3 ? [Math.ceil(held * 0.6), Math.floor(held * 0.4)] : [held]
  return pieces.map((quantity, part) => ({ origin, part, quantity }))
}

export function describe(p: Sku): Detail {
  const positions: Position[] = []
  const orders: Hold[] = []
  // A bin has a stable index even if a different bin is received into or emptied.
  stockPositions(p).forEach(bin => {
    const index = p.bins.indexOf(bin)
    const { warehouse, stockType, provider, locked:held } = bin
    const location = p.sites[warehouse]
    const position = { key: String(index), warehouse, stockType, provider, ...location,
      providerKey: p.providerKeys[provider], address: location.address || addresses[warehouse] || '',
      total: bin.quantity, locked: held, available: unheld(bin) }
    positions.push(position)
    if (!held) return
    reservations(p, bin).forEach(({ origin, part, quantity }) => {
      const seed = Number(p.id.slice(1))
      const serial = origin * 2 + part
      const second = 1798253400 - (seed % 1000) * 67 - serial * 1381
      const number = 'XS' + second + String((seed * 23 + serial * 113) % 1000).padStart(3,'0')
      const responsible = p.id === 'P200381' ? { name: '郭宁', phone: '' } : staff[(origin + part) % staff.length]
      const store = orderStores[(seed + origin + part) % orderStores.length]
      orders.push({ key: number + '/' + position.key, number, store, quantity, position, responsible })
    })
  })
  return { product: p, balance: { total: count(p), locked: locked(p), available: available(p) },
    positions, orders }
}
