import { describe, expect, it } from 'vitest'
import type { InventorySite, Snapshot } from '@/services/supplyInventory'
import { fill, useDirectReceipt } from './draft'
import { available, count, locked, toSku } from './stock'
import { describe as details } from './detail'
import { distribution } from './distribution'
import { receiptLine } from './receive'
import { issueSites, issueLines, canIssue, lineError } from './issue/issue'
import { useDraft } from './allocation/draft'
import { addressText, matches, readDirectory } from './picker/directory'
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
    const target = { ref:'warehouse:2', place:'装点猫仓库' as const, organisation:'', site:'中心仓（园区2）', address:'园区2' }
    expect(transferPreview(sku,info.positions[0],target,3)).toBeUndefined()
    expect(transferPreview(sku,info.positions[0],target,2)).toEqual([
      {name:'中心仓',before:8,after:6}, {name:'中心仓 2',before:2,after:4},
    ])
  })
  it('shows only stocked sites and categories, including stock fully reserved by orders', () => {
    const balances = snapshot.balances.map((row, index) => ({
      ...row, quantity:index === 2 ? 2 : 0, locked:index === 2 ? 2 : row.locked,
    }))
    const info = details(toSku({...snapshot, balances}, product, kind))
    const groups = distribution(info.positions)
    expect(groups.map(g=>g.name)).toEqual(['总体汇总', '装点猫仓库'])
    expect(info.balance).toEqual({total:2,locked:3,available:-1})
    for (const group of groups) {
      expect(group).toMatchObject({entries:1,...info.balance})
      expect(group.sites.map(s=>s.warehouse)).toEqual(['中心仓 2'])
      expect(group.sites[0]).toMatchObject({total:2,locked:2,available:0})
    }
    expect(info.orders[0].position).toMatchObject({warehouse:'中心仓',total:0,locked:1})
    expect(distribution(info.positions.filter(row=>row.total===0))).toEqual([])
    expect(distribution([])).toEqual([])
  })
  it('counts a stocked location once across purchase states and keeps categories separate', () => {
    const positions = details(sku).positions
    positions[2].place = '装点猫门店'
    const [all, warehouse, store] = distribution(positions)
    expect(all).toMatchObject({total:10,entries:3})
    expect(all.sites).toHaveLength(2)
    expect(warehouse).toMatchObject({name:'装点猫仓库',total:8,entries:2})
    expect(store).toMatchObject({name:'装点猫门店',total:2,entries:1})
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
    const sites = ['南门','北门'].map((address,n)=>({...site(n),place:'供应商' as const,
      ref:'supplier-warehouse:'+n,custodian:'supplier:1',address}))
    const empty = toSku({...snapshot,balances:[],holds:[],directory:{...snapshot.directory!,sites}},product,kind)
    const draft = useDirectReceipt(empty)
    expect(draft.base.value).toBe(0)
    for (const {ref,name,address,place,custodian} of sites) {
      draft.add({ref,place,organisation:custodian,site:name,address})
      fill(draft.rows.value.at(-1)!,'paid',1)
    }
    expect(new Set(draft.rows.value.map(r=>r.name)).size).toBe(2)
    draft.discard(draft.rows.value[0])
    expect(draft.receipts().map(r=>receiptLine(empty,r))).toEqual([
      {siteRef:'supplier-warehouse:1',quantity:1,note:'',providerKey:'',purchased:true},
    ])
  })
})

describe.each(['finished','accessory'] as const)('%s list movements', kind => {
  const supplier = { ...site(3), name:'工厂仓库', ref:'supplier-warehouse:3',
    place:'供应商' as const, custodian:'supplier:1', address:'' }
  const sku = toSku({...snapshot,directory:{...snapshot.directory!,sites:[site(1),site(2),supplier]}}, product, kind)
  const [one,two,three]=readDirectory(sku.directory,new Set())
  it('selects stored references without fabricating an address, even for two namesakes', () => {
    expect(readDirectory(sku.directory,new Set([one.id])).map(c=>c.id)).toEqual([two.id,three.id])
    expect(three.category).toBe('外部供应商')
    expect(addressText(three)).toBe('暂未登记地址')
    expect(matches(three,'暂未登记地址')).toBe(false)
    expect(matches(three,' 甲 ')).toBe(true)
    expect(matches(two,'园 区2')).toBe(true)
    const draft=useDirectReceipt(sku)
    draft.add(three.target)
    draft.add(three.target)
    expect(draft.rows.value).toHaveLength(3)
    fill(draft.rows.value[2],'paid',3)
    expect(receiptLine(sku,draft.receipts()[0])).toEqual({siteRef:three.id,purchased:true,providerKey:'',note:'',quantity:3})
  })
  it('preserves notes and requires every issued balance to have enough unlocked stock', () => {
    expect(canIssue(sku)).toBe(true)
    expect(canIssue({...sku,bins:sku.bins.map(b=>({...b,locked:b.quantity}))})).toBe(false)
    const rows=issueSites(sku)
    rows[0].note='南门'
    rows[1].lines[0].quantity='2'
    expect(issueLines(sku,rows)).toEqual([])
    rows[0].lines[0].quantity='3'
    expect(lineError(rows[0].lines[0])).toBe('超过可出库数量')
    expect(issueLines(sku,rows)).toEqual([])
    rows[0].lines[0].quantity='2'
    rows[0].lines[1].quantity='1'
    expect(issueLines(sku,rows)).toEqual([
      {balanceId:1,quantity:2,note:'南门'},{balanceId:2,quantity:1,note:'南门'},{balanceId:3,quantity:2,note:''},
    ])
  })
  it('keeps overflow on the last increased field and focuses a pending source before review', () => {
    const b=useDraft(sku)
    b.openTarget()
    b.destination([one.target,two.target,three.target,two.target])
    expect(b.shown.map(d=>d.to.ref)).toEqual([three.id,two.id])
    const [a,c]=b.drops
    const [paid,unpaid]=b.current.lines
    b.setAmount(a,paid,'2')
    b.setAmount(c,paid,'2')
    b.setAmount(a,paid,'1')
    expect(b.causesOverflow(c,paid)).toBe(true)
    expect(b.causesOverflow(a,paid)).toBe(false)
    expect(b.review()).toBe(false)
    b.setAmount(c,paid,'')
    b.origin=b.sites[1].name
    expect(b.review()).toBe(false)
    expect(b.current.name).toBe(b.sites[0].name)
    expect(b.issueAt(b.current.name)).toBe('待填数量')
    b.setAmount(c,unpaid,'2')
    b.setAmount(a,unpaid,'1')
    b.current.note='保留'
    b.origin=b.sites[1].name
    b.openTarget()
    b.destination([three.target,one.target])
    for(const d of b.shown) b.setAmount(d,b.current.lines[0],'1')
    expect(b.transferLines()).toEqual([])
    expect(b.review()).toBe(true)
    expect([b.total,b.paid,b.incoming,b.out.length]).toEqual([6,3,3,2])
    expect(b.groups.map(g=>[g.total,g.receivers.map(r=>[r.ref,r.amount])])).toEqual([
      [4,[[two.id,2],[three.id,2]]],[2,[[three.id,1],[one.id,1]]],
    ])
    expect(b.transferLines()).toEqual([
      {balanceId:1,siteRef:two.id,quantity:1,note:'保留'},
      {balanceId:2,siteRef:two.id,quantity:1,note:'保留'},
      {balanceId:2,siteRef:three.id,quantity:2,note:'保留'},
      {balanceId:3,siteRef:three.id,quantity:1,note:''},
      {balanceId:3,siteRef:one.id,quantity:1,note:''},
    ])
    expect(count(sku)).toBe(10)
  })
})
