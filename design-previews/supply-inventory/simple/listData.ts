import { demoHistory } from './ledger'
import { examples, sku, type Sku } from './model'

// Keep the old fixture codes as internal references. The numeric IDs are examples only.
// Each group shares a product ID. Every variant has its own spec ID and warehouse balances.
export function listExamples() {
  const source = examples()
  const ids: Record<string, [string, string]> = {
    C100826: ['299661241826', '299661244026'],
    C100827: ['299661241826', '299661244027'],
    C100831: ['299659331831', '299659334431'],
    C100865: ['299655201865', '299655204765'],
    C100887: ['299652851887', '299652854487'],
    P200406: ['299663452406', '299663455306'],
    P200378: ['299660232378', '299660235178'],
    P200452: ['299657862452', '299657865352'],
  }
  const rows = source.map(p => ({ ...p, productId: ids[p.id][0], specId: ids[p.id][1] }))
  function variant(base: string, id: string, specId: string, spec: string, quantities: [number,number,number]) {
    const product = rows.find(row => row.id === base)!
    const item: Sku = sku(id,product.name,spec,product.unit,product.image,product.supplier,quantities)
    rows.push({...item, productId:product.productId, specId})
  }
  variant('C100831','C100832','299659334432','浅灰 / 皮面',[3,4,8])
  variant('C100865','C100866','299655204766','墨灰 / 直径 80 厘米',[5,0,2])
  variant('C100887','C100888','299652854488','洞石米 / 2.2 米',[3,0,0])
  variant('C100831','C100833','299659334433','焦糖棕 / 皮面',[2,5,0])
  variant('C100865','C100867','299655204767','墨灰 / 直径 1 米',[3,0,6])
  variant('C100887','C100889','299652854489','洞石米 / 2.4 米',[5,0,7])
  variant('C100831','C100834','299659334434','米白 / 布面',[13,0,7])

  variant('P200406','P200407','299663455307','炭黑 / 90 厘米',[5,3,14])
  variant('P200378','P200379','299660235179','哑黑 / 75 厘米',[6,0,0])
  variant('P200452','P200453','299657865353','香槟金 / 73 厘米',[0,10,4])
  variant('P200406','P200408','299663455308','钛灰 / 80 厘米',[5,0,9])
  variant('P200378','P200380','299660235180','磨砂银 / 72 厘米',[4,5,0])
  variant('P200452','P200454','299657865354','古铜 / 71 厘米',[8,0,3])
  variant('P200406','P200409','299663455309','钛灰 / 90 厘米',[0,3,0])
  variant('P200378','P200381','299660235181','磨砂银 / 75 厘米',[2,1,0])
  variant('P200452','P200455','299657865355','古铜 / 73 厘米',[0,2,3])
  // Example holds by SKU, in the same warehouse and owner as the stock they reserve.
  const holds: Record<string, [number, number, number]> = {
    C100826: [2,1,2], C100827: [0,0,2], C100831: [3,0,4], C100865: [0,0,8],
    C100866: [1,0,0], C100833: [1,2,0], C100889: [2,0,1],
    P200406: [4,0,8], P200452: [3,1,0], P200407: [1,1,0], P200379: [6,0,0],
    P200408: [2,0,3], P200454: [2,0,0], P200381: [0,1,0],
  }
  for (const p of rows) {
    const [home,stored,supplied] = holds[p.id] ?? [0,0,0]
    p.bins.forEach(bin => {
      const own = bin.owner !== p.supplier
      bin.locked = bin.warehouse === p.warehouses[0] ? (own ? home : 0) : (own ? stored : supplied)
      if (bin.locked > bin.quantity) throw new Error('模拟锁定超出实物库存 '+p.id)
    })
    p.history = demoHistory(p)
  }
  return rows
}
