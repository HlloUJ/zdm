import cabinet from '../../selection-grid/assets/18.jpg'
import chair from '../../selection-grid/assets/03.jpg'
import tea from '../../selection-grid/assets/01.jpg'
import table from '../../selection-grid/assets/14.jpg'
import service from '@/pages/store-services/default-image.png'
import island from '../../selection-grid/assets/15.jpg'
import leather from '../../selection-grid/assets/10.jpg'
import basin from '../../selection-grid/assets/02.jpg'

export const money=(v:number)=>'¥ '+v.toLocaleString('en-US',{minimumFractionDigits:2})
export type Tone='done'|'active'|'wait'|'error'
export type Step = [string,Tone]
export type Line = {id:number,name:string,img:string,sku:string,spec:string,qty:number,price:number,custom?:boolean,steps:Step[]}
export const products:Line[]=[
 {id:1,name:'白灰纹大理石双盆浴室柜',img:cabinet,sku:'298872844665',spec:'白灰纹 / 1500 mm',qty:1,price:8000,custom:true,steps:[['定制延期 2 天','error'],['待发货 1 件','wait']]},
 {id:2,name:'奶油色弧背餐椅',img:chair,sku:'298872844676',spec:'奶油白 / 科技皮',qty:6,price:600,steps:[['已发 6 件','done'],['签收 4 件','done'],['运输中 2 件','active']]},
 {id:3,name:'黑金砂圆形茶几',img:tea,sku:'298872844683',spec:'黑金砂 / 直径 800 mm',qty:1,price:2800,steps:[['已发货','done'],['已签收','done'],['售后处理中','active']]},
 {id:4,name:'米色洞石长餐桌',img:table,sku:'298872844712',spec:'浅米色 / 1800 × 900 mm',qty:1,price:6800,custom:true,steps:[['定制完成','done'],['已发货','done'],['已签收','done']]},
 {id:5,name:'餐桌安装',img:service,sku:'299264433981',spec:'单次上门服务',qty:1,price:200,steps:[['已预约 12 月 19 日 14:00','active']]},
 {id:6,name:'白色金纹瀑布边岛台',img:island,sku:'298872844739',spec:'金纹白 / 2000 mm',qty:1,price:6400,custom:true,steps:[['生产中 · 预计 12 月 21 日完成','active'],['待发货 1 件','wait']]},
 {id:7,name:'焦糖皮革餐椅',img:leather,sku:'298872844751',spec:'焦糖棕 / 真皮',qty:2,price:1100,steps:[['已发 2 件','done'],['运输中 2 件','active']]},
 {id:8,name:'米色洞石一体盆浴室柜',img:basin,sku:'298872844791',spec:'浅米色 / 900 mm',qty:1,price:2000,steps:[['已发货','done'],['已签收','done']]}
]
export const basic:Line[]=[products[1],products[2]].map((p,i)=>({...p,qty:i?1:2,steps:[['待发货 '+(i?1:2)+' 件','wait']]}))
export type RecordRow={tab:string,id:string,time:string,state:string,info:string,items:Record<number,number>,tone:Tone}
function entry(tab:string,id:string,time:string,state:string,info:string,items:Record<number,number>={},tone:Tone='done'):RecordRow{
 return {tab,id,time,state,info,items,tone}
}
export const simpleLog=entry('操作记录','CZ26121801','12-18 09:33','创建订单','赵云创建订单，负责人为小乔。')
export const records=[
 entry('定制记录','DZ26120101','12-18 15:40','定制延期 2 天','原定 12 月 16 日完工，正在核对台面尺寸。',{1:1},'error'),
 entry('定制记录','DZ26120103','12-17 10:00','生产中','岩板加工中，预计 12 月 21 日完工。',{6:1},'active'),
 entry('定制记录','DZ26120102','12-13 11:45','定制完成','已按确认尺寸完成生产。',{4:1}),
 entry('收付款记录','SK26121502','12-15 12:00','登记收款','银行转账　¥ 10,000.00　经办人 小乔'),
 entry('收付款记录','SK26120101','12-01 10:30','登记收款','微信支付　¥ 10,000.00　经办人 赵云'),
 entry('发货记录','FH26121803','12-18 08:30','已发货','顺丰速运　SF1234567803',{2:2,7:2}),
 entry('发货记录','FH26121602','12-16 10:20','已发货','京东物流　JD1234567802',{2:4,3:1}),
 entry('发货记录','FH26121401','12-14 11:40','已发货','顺丰速运　SF1234567801',{4:1,8:1}),
 entry('物流记录','SF1234567803','12-18 13:25','运输中','顺丰速运 · 已离开杭州转运中心，发往上海。',{2:2,7:2},'active'),
 entry('物流记录','JD1234567802','12-17 14:03','已签收','京东物流 · 收件人已签收。',{2:4,3:1}),
 entry('物流记录','SF1234567801','12-15 17:52','已签收','顺丰速运 · 收件人已签收。',{4:1,8:1}),
 entry('安装记录','AZ26121801','12-18 11:20','已预约','12 月 19 日 14:00–16:00 上门安装餐桌。',{5:1},'active'),
 entry('售后记录','SH26121801','12-18 14:20','售后处理中','客户反馈台面有划痕，已收到照片，等待核实。',{3:1},'active'),
 entry('操作记录','CZ26120102','12-01 10:12','确认订单','小乔确认订单。'),
 entry('操作记录','CZ26120101','12-01 09:33','创建订单','赵云创建订单，负责人为小乔。')
]
export type Filter={name:string,tone:Tone,ids:number[]}
export type Group={title:string,icon:string,options:Filter[]}
const option=(name:string,tone:Tone,...ids:number[]):Filter=>({name,tone,ids})
export const groups:Group[]=[
 {title:'定制',icon:'tools',options:[option('延期 1 项','error',1),option('生产中 1 项','active',6),option('完成 1 项','done',4)]},
 {title:'发货',icon:'undertake-delivery',options:[option('已发 11/13 件','done',2,3,4,7,8),option('待发 2 件','wait',1,6)]},
 {title:'物流',icon:'vehicle',options:[option('运输中 4 件','active',2,7),option('签收 7 件','done',2,3,4,8)]},
 {title:'安装',icon:'calendar',options:[option('已预约 1 项','active',5)]},
 {title:'售后',icon:'service',options:[option('处理中 1 项','active',3)]}
]
export const simpleGroups:Group[]=[{title:'发货',icon:'undertake-delivery',options:[option('待发 3 件','wait',2,3)]}]
export const designs=['紧凑明细','进度侧栏','右侧档案','双列商品','记录目录']
