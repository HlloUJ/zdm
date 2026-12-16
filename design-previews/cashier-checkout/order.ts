import table from '../selection-grid/assets/14.jpg';
import chair from '../selection-grid/assets/03.jpg';
import tea from '../selection-grid/assets/01.jpg';
import {catalogOrderLine, type Product} from '@/pages/order/sales/cashier/model';

const goods = [
  ['米色洞石长餐桌','天然洞石 / 1800 × 900 mm',table,6800,1],
  ['奶油色弧背餐椅','奶油白 / 科技皮',chair,800,4],
  ['深色石材圆形茶几','黑金砂 / 直径 800 mm',tea,2800,1],
] as const;
export const products:Product[] = goods.map(([name,spec,url,price],i) => ({
  id:String(i),displayId:String(298868041720+i),name,kind:'成品现货',picture:{url},
  category:['餐桌','餐椅','茶几'][i],
  specs:[{id:'spec-'+i,values:[spec],cents:price*100,stock:12}]
}));
export const lines=products.map((p,i)=>({...catalogOrderLine(p,p.specs[0]),quantity:goods[i][4],photo:goods[i][2]}));
export const ids=new Set(lines.map(l=>l.id));
export const total=lines.reduce((sum,l)=>sum+l.quantity*l.cents,0);
export const count=lines.reduce((sum,l)=>sum+l.quantity,0);
export const note='送货前一天电话联系，电梯入户';
export const owner='林晓雨';
export const buyer={name:'王晓宁',tel:'13800008888'};
export const places=[
  { ...buyer,region:'广东省 / 佛山市 / 顺德区',detail:'北滘镇悦庭花园 3 栋 1201 室'},
  { name:'李文静',tel:'13900006666',region:'广东省 / 佛山市 / 南海区',detail:'桂城街道湖景公馆 2 栋 801 室'},
];
