import { describe, expect, it } from 'vitest'
import type { InventorySite, Snapshot } from '@/services/supplyInventory'
import { fill, useDirectReceipt } from './draft'
import { available, count, locked, toSku } from './stock'
import { describe as details } from './detail'
import { receiptLine } from './receive'
import { transferPreview } from './transfer'

const site = (id: number): InventorySite => ({
  name: '中心仓', ref: 'warehouse:' + id, address: '园区' + id, contact: '', phone: '', custodian: '', place: '装点猫仓库',
})
const product = { id: 101, productId: 50, name: '库存样品', label: '白色', photo: null, revision: 1 }
const snapshot: Snapshot = {
  products: { records: [product], total: 1, page: 1 }, photos: {},
  directory: { sites: [site(1), site(2)], parties: [{ key: 'supplier:1', name: '甲', type: '供应商' }] },
  balances: [
    { id: 1, skuId: 101, site: site(1), quantity: 3, locked: 1, providerKey: '', provider: '' },
    { id: 2, skuId: 101, site: site(1), quantity: 5, locked: 0, providerKey: 'supplier:1', provider: '甲' },
    { id: 3, skuId: 101, site: site(2), quantity: 2, locked: 0, providerKey: '', provider: '' },
    { id: 4, skuId: 102, site: site(2), quantity: 15, locked: 0, providerKey: '', provider: '' },
  ],
  holds: [{ balanceId: 1, quantity: 1, number: 'XS01', store: '门店', responsible: '甲', phone: '' }],
}

describe.each(['finished','accessory'] as const)('%s stock', kind => {
  const sku = toSku(snapshot, product, kind)
  it('separates SKUs and identically named locations, with one site total across purchase states', () => {
    expect([count(sku), locked(sku), available(sku)]).toEqual([10,1,9])
    const info = details(sku)
    expect(info.orders[0].position.total).toBe(3)
    expect(info.orders[0].store).toBe('门店')
    const target = { place:'装点猫仓库' as const, organisation:'', site:'中心仓（园区2）', address:'园区2' }
    expect(transferPreview(sku,info.positions[0],target,3)).toBeUndefined()
    expect(transferPreview(sku,info.positions[0],target,2)).toEqual([
      {name:'中心仓',before:8,after:6}, {name:'中心仓 2',before:2,after:4},
    ])
  })
  it('blocks all rows for a note alone or supplier omission and submits one line per entered purchase state', () => {
    const draft = useDirectReceipt(sku)
    const [a,b] = draft.rows.value
    fill(a,'paid', 4)
    draft.notes[b.id] = ' 送到北门 '
    expect(draft.issue.value?.id).toBe(b.id)
    expect(draft.receipts()).toEqual([])
    fill(b,'unpaid',2)
    expect(draft.receipts()).toEqual([])
    b.provider = 'supplier:1'
    fill(b,'paid',1)
    expect(draft.receipts().map(entry=>receiptLine(sku,entry))).toEqual([
      {siteRef:'warehouse:1',purchased:true,providerKey:'',quantity:4,note:''},
      {siteRef:'warehouse:2',purchased:true,providerKey:'',quantity:1,note:'送到北门'},
      {siteRef:'warehouse:2',purchased:false,providerKey:'supplier:1',quantity:2,note:'送到北门'},
    ])
    expect([draft.used.value.length,draft.sum.value]).toEqual([2,7])
    fill(b,'unpaid','')
    expect(b.provider).toBe('')
    fill(b,'paid',0)
    expect(draft.receipts()).toEqual([])
  })
  it('starts at zero and removes only the selected new destination', () => {
    const empty = toSku({...snapshot,balances:[],holds:[]},product,kind)
    const draft = useDirectReceipt(empty)
    expect(draft.base.value).toBe(0)
    for (const address of ['南门','北门']) {
      draft.add({place:'供应商',organisation:'supplier:1',site:'其他',address})
      fill(draft.rows.value.at(-1)!,'paid',1)
    }
    expect(new Set(draft.rows.value.map(r=>r.name)).size).toBe(2)
    draft.discard(draft.rows.value[0])
    expect(draft.receipts().map(r=>receiptLine(empty,r))).toEqual([
      {siteRef:'other',custodian:'supplier:1',address:'北门',quantity:1,note:'',providerKey:'',purchased:true},
    ])
  })
})
