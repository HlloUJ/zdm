import island from '../selection-grid/assets/15.jpg';
import stool from '../selection-grid/assets/10.jpg';
import cabinet from '../selection-grid/assets/18.jpg';
import woven from '../selection-grid/assets/12.jpg';
import basin from '../selection-grid/assets/02.jpg';
import table from '../selection-grid/assets/14.jpg';
import chair from '../selection-grid/assets/03.jpg';
import tea from '../selection-grid/assets/01.jpg';
import {catalogOrderLine, type Product} from '@/pages/order/sales/cashier/model';

const sample = [
  ['米色洞石长餐桌','天然洞石 / 1800 × 900 mm',table,6800,1],
  ['奶油色弧背餐椅','奶油白 / 科技皮',chair,800,4],
  ['深色石材圆形茶几','黑金砂 / 直径 800 mm',tea,2800,1],
  ['白色金纹瀑布边岛台','金纹白 / 2000 × 900 mm',island,6400,1],
  ['焦糖皮革餐椅','焦糖棕 / 真皮',stool,1100,2],
  ['白灰纹大理石双盆浴室柜','白灰纹 / 1500 mm',cabinet,3600,1],
  ['胡桃木藤编餐椅','胡桃木 / 原色藤编',woven,980,2],
  ['米色洞石一体盆浴室柜','浅米色 / 900 mm',basin,2000,1],
] as const;
export const plan=Number(new URLSearchParams(location.search).get('plan')) || 22;
export const simpleLayout=plan===12;
export const alternatives=plan>=13 && plan<=22;
export const checkoutFields=plan===11 || simpleLayout || alternatives;
export const refined=plan===8 || plan===9 || plan===10 || checkoutFields;
export const compact=plan===7 || refined;
const goods=compact?sample:sample.slice(0,3);
export const products:Product[] = goods.map(([name,spec,url,price],i) => ({
  id:String(i),displayId:String(298868041720+i),name:refined && i===0?'米色洞石长餐桌 · 天然石材圆角加厚台面搭配实木双柱底座六人位':name,kind:'成品现货',picture:{url},
  category:['餐桌','餐椅','茶几','岛台','餐椅','浴室柜','餐椅','浴室柜'][i],
  specs:[{id:'spec-'+i,values:[spec],cents:price*100,stock:12}]
}));
export const lines=products.map((p,i)=>({...catalogOrderLine(p,p.specs[0]),
  quantity:goods[i][4],photo:goods[i][2],
  ...(compact && (i===0 || i===3) ? {customized:true}:{}),
  ...(compact && (i===2 || (refined && i===3)) ? {specId:undefined,productId:undefined}:{}),
}));
export const ids=new Set(lines.map(l=>l.id));
export const total=lines.reduce((sum,l)=>sum+l.quantity*l.cents,0);
export const count=lines.reduce((sum,l)=>sum+l.quantity,0);
export const note=refined
  ? '送货前一天电话联系，电梯入户。请在工作日上午十点后送达，餐桌与岛台分开包装，搬运时注意保护门框和客厅木地板。'
  : '送货前一天电话联系，电梯入户';
export const owner='林晓雨';
export const staffOptions=[owner,'周明','陈佳宁','王思远','刘洋','赵欣'].map(name=>({value:name,label:name}));
export const buyer={name:'王晓宁',tel:'13800008888'};
// 仅展示订单负责人名下的模拟客户。相同组织内其他负责人的记录不匹配。
const contacts=[
  {owner, ...buyer},
  {owner,tel:'13800006666',name:''},
  {owner:'周明',tel:'13800007777',name:'周女士'},
];
export function findCustomer(phone:string, responsible=owner){
  return contacts.find(row=>row.owner===responsible && row.tel===phone);
}
// 模拟本次开单之前的购买记录。客户资料是否存在不决定购买次数。
const purchases = new Map([
  [buyer.tel, 3],
  ['13800005555', 1],
]);
export function previousPurchases(phone:string) {
  return purchases.get(phone) ?? 0;
}
export const places=[
  { ...buyer,region:'广东省 / 佛山市 / 顺德区',detail:'北滘镇悦庭花园 3 栋 1201 室'},
  { name:'李文静',tel:'13900006666',region:'广东省 / 佛山市 / 南海区',detail:'桂城街道湖景公馆 2 栋 801 室'},
];
