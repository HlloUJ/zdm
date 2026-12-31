// Isolated demonstration state. No storage, networking, order service or real inventory mutations.
import { reactive, computed } from 'vue'
import { items as seedProducts, flows as seedFlows, locks as seedLocks, total, type Product, sites } from '../model'
export {sites, siteOptions, kindOptions, commonFilters, labelOf, matches, numberText, metrics,
  statusOf, total, type Product, type Metric} from '../model'

export type Direction = '入库' | '出库'
export type Hold = typeof seedLocks[number]
export type Movement = typeof seedFlows[number] & {order:string; note:string}
export type Sheet = {
  id:string; direction:Direction; kind:string; order:string; site:number; note:string; time:string; actor:string; lines:Movement[]
}
export type Draft = {
  direction:Direction; site:number; kind:string; order:string; note:string
  lines:{sku:string;qty:number|undefined}[]
}
export const reasons = {入库:['普通入库','期初入库','生产入库','退货入库'],出库:['领用出库','报损出库','其他出库','发货出库']}
const initial = structuredClone({products:seedProducts,holds:seedLocks,records:seedFlows})
export const items = reactive(initial.products)
export const locks = reactive(initial.holds)
export const flows = reactive<Movement[]>(initial.records.map(m=>({
  ...m, ref:m.kind==='发货出库'?'CK2612260'+m.ref.slice(-3):m.ref,
  order:m.ref.startsWith('XS')?m.ref:'',note:''
})))
export const documents = computed(()=>{
  const index=new Map<string,Sheet>()
  for(const line of flows){
    if(!line.ds)continue
    const {ref:id,time,actor,site,kind,order,note}=line
    if(!index.has(id)) index.set(id,{id,time,actor,site,kind,order,note,direction:line.ds>0?'入库':'出库',lines:[]})
    index.get(id)!.lines.push(line)
  }
  return [...index.values()]
})
export const product = (sku:string)=>items.find(p=>p.id===sku)!
export const heldBy = (id:string)=>locks.find(l=>l.order===id)
export function newDraft(direction:Direction,p?:Product,site?:number,lock?:Hold):Draft{
  const best=p?.bins.find(b=>b.free>0)
  return {direction,site:lock?.site??site??(direction==='出库'?best?.id:undefined)??0,
    kind:lock?'发货出库':reasons[direction][0], order:lock?.order||'',note:'',
    lines:lock?[{sku:lock.p.id,qty:lock.qty}]:p?[{sku:p.id,qty:1}]:[]}
}
export function preview(d:Draft){
  const incoming=d.direction==='入库', shipping=d.kind==='发货出库'
  const hold=heldBy(d.order)
  return d.lines.map(line=>{
    const p=product(line.sku), b=p.bins[d.site]
    const qty=Number(line.qty)
    const max=shipping?Math.min(b.locked,hold?.qty??0):b.free
    const ds=incoming?qty:-qty,dl=shipping?-qty:0
    const error=!Number.isSafeInteger(qty)||qty<1||!Number.isSafeInteger(b.stock+qty)?'请输入有效的正整数':
      shipping&&(!hold||hold.p.id!==line.sku||hold.site!==d.site)?'请重新选择锁定订单':
      !incoming&&qty>max?(shipping?'该订单仅锁定 ':'该地点可售 ')+max+' '+p.unit:''
    return {line,p,b,ds,dl,qty,max,error,stock:b.stock+ds,locked:b.locked+dl,free:b.free+ds-dl}
  })
}
export function problem(d:Draft){
  if(!sites[d.site]||!reasons[d.direction].includes(d.kind))return '请补全单据信息'
  if(d.kind==='发货出库'&&(!heldBy(d.order)||d.lines.length!==1))return '请选择要发货的订单'
  if(!d.lines.length)return '请先添加商品规格'
  if(new Set(d.lines.map(l=>l.sku)).size!==d.lines.length)return '请合并重复的商品规格'
  return preview(d).find(r=>r.error)?.error||''
}
let serial=0
export function post(d:Draft):Sheet{
  if(problem(d))throw new Error('当前单据不能提交')
  const id=(d.direction==='入库'?'RK':'CK')+'261226'+String(++serial).padStart(4,'0')
  const time='12-26 '+String(13+Math.floor(serial/60)).padStart(2,'0')+':'+String(serial%60).padStart(2,'0')
  const lines=preview(d).map(({p,b,ds,dl,stock,locked,free})=>{
    Object.assign(b,{stock,locked,free})
    p.stock=total(p.bins.map(s=>s.stock))
    p.locked=total(p.bins.map(s=>s.locked))
    p.free=p.stock-p.locked
    p.places=p.bins.filter(s=>s.stock>0).length
    if(dl){
      const hold=heldBy(d.order)!
      hold.qty+=dl
      if(hold.qty===0)locks.splice(locks.indexOf(hold),1)
    }
    return {p,site:b.id,kind:d.kind,ref:id,time,actor:'林晓',order:d.order,note:d.note.trim(),
      ds,dl,stock,locked,free}
  })
  flows.unshift(...lines)
  return documents.value.find(doc=>doc.id===id)!
}
