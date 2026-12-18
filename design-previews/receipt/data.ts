import type { SalesOrder } from '@/services/storeSalesOrders';
export const channels = ['现金','银行转账','微信','支付宝'];
export const types = ['定金','进度款','尾款','全款'];
export const options = (names:string[]) => names.map(value=>({value,label:value}));
export const money = (value:number) => '¥ '+value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
export const rows = [
  ['XS202612180086','12月18日','杭州市西湖区文一西路 · 春晓苑 3 幢 1202',12860,3000,'云杉木双人床','原木色 · 1.8 m',8260,'藤编床头柜','胡桃色 · 50 cm'],
  ['XS202612150061','12月15日','杭州市拱墅区湖墅南路 · 青云里 6 幢 501',9360,2000,'白蜡木餐桌','原木色 · 1.6 m',6360,'弧背餐椅','亚麻色 · 标准款'],
].map(([number,day,address,total,received,first,spec,price,second,spec2]) => {
  const quantity = 3;
  const lines = [first,second].map((name,i)=>{
    const amount=i?Number(total)-Number(price):Number(price);
    return {id:String(i),name:String(name),specification:String(i?spec2:spec),amount,quantity:i+1,price:amount/(i+1),
      sku:'SP00'+(i+1),unit:'件',sourceType:'finished' as const,serviceStatus:null,imageUrl:null,manualEntry:false,
      customized:false,shipped:0,cancelled:0,pending:i+1};
  });
  return {id:String(number), number:String(number), customerName:'林知夏', phone:'13800006826', address:String(address),
    ownerName:'陈佳', creator:'陈佳',createdAt:'2026-12-'+String(day).slice(3,5)+'T10:26:00',status:'confirmed',
    total:Number(total),received:Number(received),outstanding:Number(total)-Number(received),quantity,
    pending:quantity,shipped:0,refund:0,warnings:[],lines} satisfies SalesOrder & {address:string};
});
export type Order = typeof rows[number];
export const filters = [
  {key:'keyword',label:'订单',searchScope:'订单号/客户姓名/联系电话'},
  ...['负责人','收款状态','异常'].map((label,i)=>({key:['owner','payment','warning'][i],label,kind:'select' as const,options:[]})),
];
