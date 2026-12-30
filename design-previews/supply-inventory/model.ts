import table from '../selection-grid/assets/04.jpg'
import chair from '../selection-grid/assets/03.jpg'
import leg from '../selection-grid/assets/05.jpg'
import tea from '../selection-grid/assets/01.jpg'
import frame from '../selection-grid/assets/08.jpg'
import desk from '../selection-grid/assets/14.jpg'
import copper from '../selection-grid/assets/06.jpg'
import wood from '../selection-grid/assets/12.jpg'
import grey from '../selection-grid/assets/13.jpg'
import island from '../selection-grid/assets/16.jpg'

export const views = [
  ['01','规格台账','先查规格，再看各处的实物与锁定。适合日常查货，跨仓比较要展开。'],
  ['02','跨仓对比','横向对比各处可售数，切换库存或锁定。适合找货，地点多时需要横向滚动。'],
  ['03','按地点查货','先选仓库或门店，再查该处的库存。适合库管交接，跨仓情况要看详情。'],
  ['04','配货试算','输入需求量，试算哪些地点能够配齐。适合答复门店，批量查货效率较低。'],
  ['05','盘点差异','优先核对可能影响订单的差异。适合处理异常，日常查询需要切换到商品库存。'],
]
export const sites = [
  { id:0, name:'南安中心仓', region:'泉州 · 南安水头', owner:'周志明', kind:'仓库' },
  { id:1, name:'厦门五缘湾店', region:'厦门 · 湖里', owner:'陈珊', kind:'门店' },
  { id:2, name:'泉州东海店', region:'泉州 · 丰泽', owner:'李泽', kind:'门店' },
  { id:3, name:'晋江陈埭店', region:'泉州 · 晋江', owner:'吴敏', kind:'门店' },
]
export const metrics = { stock:'库存数量', locked:'锁定数量', free:'可售数量' } as const
export type Metric = keyof typeof metrics
export const total = (values:number[])=>values.reduce((a,b)=>a+b,0)
function product(id:string, image:string, name:string, spec:string, unit:string, oversell:boolean, stock:number[], locked:number[]){
  const bins = sites.map((site,i)=>({...site, stock:stock[i], locked:locked[i], free:stock[i]-locked[i]}))
  const kind = id.startsWith('P') ? '配件' : '成品现货'
  return { id,image,name,spec,unit,oversell,kind,bins,stock:total(stock),locked:total(locked),
    free:total(stock)-total(locked), places:bins.filter(s=>s.stock>0).length }
}
export const items = [
  product('C100826',table,'奶油白金纹圆餐桌','奶油白 / Φ 1.5 m','张',false,[10,5,3,0],[2,1,0,0]),
  product('C100827',table,'奶油白金纹圆餐桌','奶油白 / Φ 1.8 m','张',true,[2,0,1,0],[2,0,1,0]),
  product('C100831',chair,'弧背软包餐椅','米白 / 皮面','把',true,[24,8,4,6],[6,2,0,0]),
  product('P200378',leg,'梯形钢制桌腿','哑黑 / 72 cm','对',false,[8,4,0,2],[3,2,0,0]),
  product('C100865',tea,'深色石材圆茶几','墨灰 / Φ 90 cm','张',false,[0,0,0,0],[0,0,0,0]),
  product('P200406',frame,'中央蜘蛛桌架','炭黑 / 80 cm','套',true,[0,0,0,0],[0,0,0,0]),
  product('C100887',desk,'米色洞石长餐桌','洞石米 / 2.0 m','张',false,[3,0,2,1],[0,0,1,0]),
  product('P200452',copper,'拉丝金属桌腿','香槟金 / 71 cm','对',false,[16,5,1,4],[4,0,0,2]),
  product('C100909',wood,'胡桃木藤编餐椅','胡桃木 / 原色','把',false,[7,0,4,2],[1,0,0,1]),
  product('C100922',grey,'深灰石材椭圆餐桌','深灰 / 1.8 m','张',true,[2,1,0,0],[0,1,0,0]),
  product('C100927',island,'墨绿石材中岛','墨绿 / 2.2 m','件',false,[0,1,1,0],[0,0,1,0]),
]
export type Product = typeof items[number]
export type SiteStock = Product['bins'][number]
export const kindOptions = ['成品现货','配件'].map(value=>({value,label:value}))
export const siteOptions = sites.map(s=>({value:s.id,label:s.name}))
export const labelOf = (p:Product)=>p.name+' · '+p.spec+' · '+p.id
export function matches(p:Product, query:string) {
  return labelOf(p).toLowerCase().includes((query||'').trim().toLowerCase())
}
export function statusOf(row:Pick<Product,'stock'|'free'|'locked'>) {
  return !row.stock?'无库存':!row.free?'全部锁定':row.locked?'部分锁定':'未锁定'
}
export const locks = items.flatMap((p,i)=>p.bins.filter(b=>b.locked>0).map(b=>({
  p,site:b.id, qty:b.locked, order:'XS26122'+(6-i%3)+'0'+(368-i*7-b.id),
  from:sites[1+(b.id+i)%3].name, time:'12-'+(26-i%3)+' '+(10+(i%3))+':'+(48-b.id*6-i),
  cause:p.oversell?'备货锁定':'订单锁定'
}))).sort((a,b)=>b.time.localeCompare(a.time))

// A short, internally consistent sample history. Locking affects availability only.
export const flows = items.flatMap((p,i)=>p.bins.flatMap(b=>{
  const result = []
  const lock=locks.find(l=>l.p===p && l.site===b.id)
  const make=(kind:string,ref:string,time:string,ds:number,dl:number,stock:number,locked:number,actor:string)=>({
    p,site:b.id,kind,ref,time,ds,dl,stock,locked,free:stock-locked,actor
  })
  if(lock) result.push(make(lock.cause,lock.order,lock.time,0,b.locked,b.stock,b.locked,'系统'))
  const shipped=i===0 && b.id===0 || i===4 && b.id===2
  if(shipped){
    const shippedOrder='XS2612230'+(214+i)
    result.push(make('发货出库',shippedOrder,'12-26 09:35',-2,-2,b.stock,0,b.owner))
    result.push(make('订单锁定',shippedOrder,'12-25 17:20',0,2,b.stock+2,2,'系统'))
  }
  if(b.stock || shipped) {
    const n=b.stock+(shipped?2:0)
    result.push(make('期初入库','RK2612210'+(216+i*4+b.id),'12-21 09:'+String(12+i*4+b.id),n,0,n,0,b.owner))
  }
  return result
})).sort((a,b)=>b.time.localeCompare(a.time))
export type Flow = typeof flows[number]

function discrepancy(i:number,site:number,actual:number,ref:string,time:string,note:string){
  const p=items[i], bin=p.bins[site]
  return {p,site,bin,actual,ref,time,note,diff:actual-bin.stock,risk:actual<bin.locked}
}
export const cases = [
  discrepancy(1,0,1,'PD261226001','12-26 11:05','一张已贴单，另一张未在原货位找到。请核对备货区和移库记录。'),
  discrepancy(3,1,3,'PD261226002','12-26 10:32','展厅和库房合计三对，需复核样品区。'),
  discrepancy(2,2,6,'PD261226003','12-26 09:50','展厅多出两把同款餐椅，请核对规格和最近一次入库记录。'),
  discrepancy(7,0,15,'PD261226004','12-26 09:28','成对清点后少一对，需核对包装清单。'),
]
export type CountCase=typeof cases[number]
export const numberText=(n:number)=>n>0?'+'+n:n===0?'—':'−'+Math.abs(n)
export const commonFilters = [
  {key:'q',label:'商品',searchScope:'商品名称、规格或规格编号'},
  {key:'kind',label:'商品类型',kind:'select',options:kindOptions},
] as const
export const categories=['入库','出库','调拨','盘点']
