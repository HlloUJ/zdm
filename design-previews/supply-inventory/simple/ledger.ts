import { addresses, describe } from './detail'
import { transferStock } from './transfer'
import { save, type Operation, type Sku } from './stock'

const pad = (n: number | string) => String(n).padStart(2,'0')
export function localDay(date: Date) {
  return [date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-')
}
export function displayTime(timestamp: string) {
  return timestamp.replace(/(\d{1,2}:\d{2}):\d{2}$/, '$1').replace(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/,(_,y,m,d)=>[y,pad(m),pad(d)].join('-'))
}

// Replay an independent local sample, leaving the approved list quantities and holds intact.
export function demoHistory(p: Sku) {
  if (!p.bins.some(bin=>bin.quantity)) return []
  const past: Sku = { ...p, sites:{...p.sites}, bins: p.bins.map(bin=>({...bin,quantity:0,locked:0})), history:[] }
  let shipment=0
  function record(action:Operation,index:number,amount:number,note:string) {
    if (!amount) return
    const bin = past.bins[index]
    const change=save(past,{action,source:bin,amount},note)
    if (!change) throw new Error('模拟出入库数据异常 '+p.id)
    // Only the example order shipments have an order ID. Manual issues remain unlinked.
    if (action==='出库') change.orderId='30'+p.id.slice(1)+String(++shipment).padStart(4,'0')
  }
  const replenishment = Math.min(2,p.bins[0].quantity)
  const lastChange = Math.min(2,p.bins[2].quantity)
  p.bins.forEach((bin,i) => {
    const adjustment = i===0 ? -replenishment : i===2 ? replenishment-lastChange : i===3 ? lastChange : 0
    record('入库',i,bin.quantity+adjustment,'首次入库')
  })
  for (const amount of [3,5,1,4,2]) {
    record('入库',0,amount,'中心仓补货')
    record('出库',0,amount,'订单发货')
    record('入库',3,amount+1,'工厂专留给装点猫')
    record('购买变更',3,amount+1,'转为装点猫自有')
    record('出库',2,amount+1,'工厂仓库发货')
  }
  record('购买变更',3,lastChange,'买入后继续寄存')
  if (replenishment) {
    const source=describe(past).positions.find(position=>position.key==='2')
    const site=p.warehouses[0]
    const home={place:'装点猫仓库' as const,organisation:'',site,address:addresses[site]}
    if (!source || !transferStock(past,source,home,replenishment,'中心仓补货')) throw new Error('模拟调拨异常 '+p.id)
  }
  if (past.bins.some((bin,i)=>bin.quantity!==p.bins[i].quantity)) throw new Error('模拟结存不符 '+p.id)
  const now = new Date()
  past.history.forEach((entry,i) => {
    const day = new Date(now.getFullYear(),now.getMonth(),now.getDate()-1-i)
    entry.time = localDay(day)+' '+pad(16-i%8)+':'+pad((i*7+26)%60)+':'+pad((i*13+4)%60)
    entry.by = ['林晓','郑婉','张凯'][i%3]
  })
  return past.history
}
