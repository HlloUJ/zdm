import type { UploadFile } from 'tdesign-vue-next';
import type { SalesOrder } from '@/services/storeSalesOrders';
import { request } from '@/services/http';
import { listStorePaymentNameOptions, type StorePaymentNameOption } from '@/services/storePaymentNames';

export const channels = ['现金', '银行转账', '微信', '支付宝'];

export type Order = Pick<SalesOrder, 'id'|'number'|'status'|'customerName'|'phone'|'ownerName'|'createdAt'> & {
  total:string;
  received:string;
  version:string;
  address:string;
  lines:{name:string; specification:string; quantity:number}[];
};
export interface ReceiptSession {
  context:string;
  order:Order;
  names:StorePaymentNameOption[];
}
interface Entry {
  method:string;
  nature:string;
  at:string;
  amount:string;
  proof:UploadFile[];
}

const base = (id:string) => '/store/sales-orders/'+encodeURIComponent(id)+'/receipts';

export async function loadReceipt(id:string, context:string, signal:AbortSignal):Promise<ReceiptSession> {
  const [order,names] = await Promise.all([
    request<Order>(base(id)+'/context?'+new URLSearchParams({context}),{signal}),
    listStorePaymentNameOptions(),
  ]);
  if(order.id!==id) throw new Error('订单已变化，请刷新后重试');
  return {order,names,context};
}

// Keep selected files local until the form is valid. A failed attempt releases only its own temporary media.
export async function registerReceipt(session:ReceiptSession, requestId:string, rows:Entry[], remark:string, signal:AbortSignal) {
  const {order,names,context}=session;
  const url=base(order.id);
  const query='?'+new URLSearchParams({context});
  const uploaded:string[]=[];
  try {
    const items=[];
    for(const row of rows){
      const name=names.find(option=>option.id===row.nature);
      if(!name) throw new Error('请重新选择款项名称');
      const proofIds:string[]=[];
      for(const file of row.proof){
        if(!file.raw) throw new Error('请重新选择收款凭证');
        const body=new FormData();
        body.append('file',file.raw);
        const proof=await request<string>(url+'/proofs'+query,{method:'POST',body,signal});
        uploaded.push(proof);
        proofIds.push(proof);
      }
      items.push({paymentNameId:name.id,version:name.version,channel:row.method,receivedAt:row.at,amount:row.amount,proofIds});
    }
    await request<void>(url,{method:'POST',signal,body:JSON.stringify({context,version:order.version,requestId,remark,items})});
  } catch(error){
    await Promise.allSettled(uploaded.map(id=>request<void>(url+'/proofs/'+encodeURIComponent(id)+query,{method:'DELETE'})));
    throw error;
  }
}
