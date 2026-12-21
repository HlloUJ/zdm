import cabinet from '../selection-grid/assets/18.jpg'
import stool from '../selection-grid/assets/10.jpg'
import table from '../selection-grid/assets/14.jpg'
import basin from '../selection-grid/assets/02.jpg'
import chair from '../selection-grid/assets/03.jpg'
export const lines = [
 {id:1,name:'白灰纹大理石双盆浴室柜',sku:'298872844665',spec:'进口岩板 · 全新升级双重承托 / 1500 mm',qty:1,price:14000,img:cabinet,custom:true},
 {id:2,name:'奶油色弧背餐椅',sku:'298872844676',spec:'奶油白 / 科技皮',qty:2,price:250,img:chair},
 {id:3,name:'焦糖皮革餐椅',spec:'焦糖棕 / 60 × 60 × 60 cm',qty:4,price:200,img:stool,custom:true},
 {id:4,name:'餐桌安装',sku:'299264433981',spec:'单次服务',qty:1,price:100,img:table,service:true},
 {id:5,name:'台面安装',sku:'299264413797',spec:'单次服务',qty:1,price:200,img:basin,service:true},
]
export const money=(amount:number)=>'¥ '+amount.toLocaleString('en-US',{minimumFractionDigits:2})
export const modules = [
 {label:'商品明细',icon:'root-list',count:'5'},
 {label:'物流信息',icon:'undertake-delivery',count:'2'},
 {label:'售后信息',icon:'service',count:'1'}
]
export const events = [
 {id:'SH20261218001',kind:2,time:'12-18 14:20',name:'焦糖皮革餐椅',quantity:1,status:'处理中',info:'客户反馈椅面有划痕，已收到照片，等待核实。',history:[['12-18 14:20','已收到客户补充的商品照片'],['12-18 13:45','客户提交售后申请']]},
 {id:'SF123456789001',kind:1,time:'12-18 11:32',name:'白灰纹大理石双盆浴室柜',quantity:1,status:'运输中',info:'顺丰速运 · 已离开杭州转运中心，发往上海。',history:[['12-18 11:32','已离开杭州转运中心，发往上海'],['12-18 08:10','快件已由杭州滨江营业部揽收']]},
 {id:'JD123456789002',kind:1,time:'12-18 09:16',name:'焦糖皮革餐椅',quantity:4,status:'已签收',info:'京东物流 · 收件人已签收。',history:[['12-18 09:16','收件人已签收'],['12-18 07:48','上海徐汇营业部正在派送'],['12-17 17:00','快件已揽收']]}
]
