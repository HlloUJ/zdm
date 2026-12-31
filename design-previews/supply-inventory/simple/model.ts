import table from '../../selection-grid/assets/04.jpg'
import chair from '../../selection-grid/assets/03.jpg'
import leg from '../../selection-grid/assets/05.jpg'
import tea from '../../selection-grid/assets/01.jpg'
import frame from '../../selection-grid/assets/08.jpg'
import desk from '../../selection-grid/assets/14.jpg'
import copper from '../../selection-grid/assets/06.jpg'

export const platform = '装点猫'
export type Action = '入库' | '出库' | '变更货主'
export type Bin = { warehouse: string; owner: string; quantity: number; locked?: number }
export type Preview = {
  action: Action; owner: string; warehouse: string; nextOwner?: string; amount: number
  before: number; after: number; nextBefore: number; nextAfter: number
  siteBefore: number; siteAfter: number; totalBefore: number; totalAfter: number
}
export type Change = Preview & { time: string; note: string; by: string }
export type Sku = {
  id: string; name: string; spec: string; unit: string; kind: string; image: string
  productId?: string; specId?: string
  supplier: string; warehouses: string[]; bins: Bin[]; history: Change[]
}
const stone = '福建石材厂'
const metal = '泉州五金厂'
export function sku(id:string, name:string, spec:string, unit:string, image:string, supplier:string,
  [home, stored, supplied]:number[]):Sku {
  const warehouses = ['装点猫中心仓', supplier + '仓库']
  // An owner may keep goods in either warehouse, including a new combination created on receipt.
  const bins = warehouses.flatMap((warehouse,i) => [
    {warehouse, owner:platform, quantity:i === 0 ? home : stored},
    {warehouse, owner:supplier, quantity:i === 0 ? 0 : supplied},
  ])
  return { id, name, spec, unit, image, supplier, kind:id.startsWith('C')?'成品现货':'配件', warehouses, bins, history:[] }
}
export function examples():Sku[] {
  return [
    sku('C100826','岩板圆餐桌','奶油白 / 直径 1.5 米','张',table,stone,[10,5,20]),
    sku('C100827','岩板圆餐桌','奶油白 / 直径 1.8 米','张',table,stone,[5,3,12]),
    sku('P200406','岩板餐桌底座','炭黑 / 80 厘米','套',frame,metal,[30,0,50]),
    sku('P200378','梯形钢制桌腿','哑黑 / 72 厘米','对',leg,metal,[0,0,0]),
    sku('C100831','弧背软包餐椅','米白 / 皮面','把',chair,'安溪家具厂',[6,0,14]),
    sku('C100865','深色石材圆茶几','墨灰 / 直径 90 厘米','张',tea,stone,[0,0,8]),
    sku('P200452','拉丝金属桌腿','香槟金 / 71 厘米','对',copper,metal,[18,6,0]),
    sku('C100887','洞石长餐桌','洞石米 / 2 米','张',desk,stone,[0,0,0]),
  ]
}
export const count = (p:Sku, where:(b:Bin)=>boolean = () => true) =>
  p.bins.reduce((sum,b)=>sum+(where(b)?b.quantity:0),0)
// Order holds remain part of physical inventory. A manual issue uses only the unheld balance.
export const locked = (p:Sku) => p.bins.reduce((sum,b)=>sum+(b.locked??0),0)
export const available = (p:Sku) => count(p)-locked(p)
export const unheld = (bin:Bin) => bin.quantity-(bin.locked??0)
export const occupied = (p:Sku) => p.bins.filter(b=>b.quantity > 0)
export function preview(p:Sku, action:Action, owner:string, warehouse:string, amount:number):Preview|null {
  const current = p.bins.find(b=>b.owner===owner && b.warehouse===warehouse)
  if (!current || !Number.isSafeInteger(amount) || amount<=0) return null
  if (action!=='入库' && unheld(current)<amount) return null
  const target = action==='变更货主' ? p.bins.find(b=>b.owner!==owner && b.warehouse===warehouse) : undefined
  if (action==='变更货主' && !target) return null
  const before=current.quantity, nextBefore=target?.quantity??0
  const after=before+(action==='入库'?amount:-amount), nextAfter=target ? nextBefore+amount : 0
  const delta=after-before+nextAfter-nextBefore
  const siteBefore=count(p,b=>b.warehouse===warehouse),totalBefore=count(p)
  if (!Number.isSafeInteger(totalBefore+delta)) return null
  return {action,owner,warehouse,nextOwner:target?.owner,amount,before,after,nextBefore,nextAfter,
    siteBefore,siteAfter:siteBefore+delta,totalBefore,totalAfter:totalBefore+delta}
}
// Only a confirmed draft changes the page-local sample. No service or persistent storage.
export function save(p:Sku, draft:Preview, note:string):Change|undefined {
  const change = preview(p,draft.action,draft.owner,draft.warehouse,draft.amount)
  if (!change) return
  for (const b of p.bins) {
    if (b.warehouse !== change.warehouse) continue
    if (b.owner===change.owner) b.quantity=change.after
    if (b.owner===change.nextOwner) b.quantity=change.nextAfter
  }
  const time = new Date().toLocaleString('zh-CN',{hour12:false})
  const record={...change,note:note.trim(),time,by:'林晓'}
  p.history.unshift(record)
  return record
}
export function summary(p:Sku,c:Preview) {
  const size=c.amount+' '+p.unit
  return c.nextOwner
    ? c.owner+'已将 '+size+' 转给'+c.nextOwner+'，'+c.warehouse+'仍有 '+c.siteAfter+' '+p.unit
    : c.owner+'在'+c.warehouse+c.action+' '+size+'，该规格合计 '+c.totalAfter+' '+p.unit
}
