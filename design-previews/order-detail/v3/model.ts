import {basic,products,records,simpleLog,type Line,type RecordRow,type Tone} from '../v2/sample'
export const variants=['行内展开','右侧并排','就近浮层','底部固定','单品专页']
export const complexLines=products.map(p=>p.id===3?{...p,custom:true}:p)
export const simpleLines=basic
const simple:RecordRow[]=[
 {id:'FH26121811',tab:'发货记录',time:'12-18 11:30',state:'已发货',info:'顺丰速运　SF1234567811',items:{2:2},tone:'done'},
 {id:'SF1234567811',tab:'物流记录',time:'12-18 14:10',state:'运输中',info:'顺丰速运 · 已到达杭州转运中心，预计明日送达。',items:{2:2},tone:'active'},
 {...simpleLog,id:'CZ26121802',time:'12-18 10:05',state:'确认订单',info:'小乔确认订单。'}, simpleLog
]
const custom:RecordRow={id:'DZ26120104',tab:'定制记录',time:'12-14 16:10',state:'定制完成',info:'黑金砂台面按直径 800 mm 加工，边缘已做圆角处理。',items:{3:1},tone:'done'}
export const ledger=(large:boolean)=>large?[custom,...records]:simple
export const shipped=(p:Line,rows:RecordRow[])=>rows.filter(r=>r.tab==='发货记录').reduce((n,r)=>n+(r.items[p.id]||0),0)
export type Stage={key:string,title:string,icon:string,tone:Tone,state:string,summary:string,records:RecordRow[]}
export function progress(p:Line,rows:RecordRow[]):Stage[]{
 const matches=(type:string)=>rows.filter(r=>r.tab===type+'记录'&&r.items[p.id]).sort((a,b)=>b.time.localeCompare(a.time))
 const result:Stage[]=[]
 function add(title:string,icon:string,state:string,summary:string,tone:Tone){
   result.push({key:title,title,icon,state,summary,tone,records:matches(title)})
 }
 const custom=matches('定制')[0]
 if(custom) add('定制','tools',custom.state.replace(/^定制/,''),custom.tone==='error'?'正在核对台面尺寸':custom.tone==='active'?'预计 12 月 21 日完成':custom.time.slice(0,5).replace('-',' 月 ')+' 日完工',custom.tone)
 const install=matches('安装')[0]
 if(install) add('安装','calendar',install.state,'12 月 19 日 14:00–16:00 上门',install.tone)
 else {
   const n=shipped(p,rows),batches=matches('发货').length
   add('发货','undertake-delivery',n?'已发货':'待发货',n?(batches>1?batches+' 批，共 ':'')+n+' 件已发出':(custom&&custom.tone!=='done'?'等待定制完成，':'')+p.qty+' 件待发',n?'done':'wait')
 }
 const parcels=matches('物流')
 if(parcels.length){
   const received=parcels.reduce((n,r)=>n+(r.tone==='done'?r.items[p.id]:0),0)
   const moving=shipped(p,rows)-received
   add('物流','vehicle',moving?'运输中':'已签收',parcels.length>1?received+' 件签收，'+moving+' 件在途':moving?'已到杭州，预计明日送达':parcels[0].time+' 签收',moving?'active':'done')
   if(parcels.length===1&&moving&&p.id===7)result[result.length-1].summary='已离开杭州，发往上海'
 }
 const after=matches('售后')[0]
 if(after)add('售后','service','处理中','台面划痕，待核实照片',after.tone)
 return result
}
