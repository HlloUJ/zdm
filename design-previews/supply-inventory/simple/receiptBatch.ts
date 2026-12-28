import { computed, reactive, ref } from 'vue'
import { lookup, ownSites, type Place } from '../receipt/locations'
import { distribution } from './distribution'
import { describe } from './detail'
import { count, own, type Sku } from './stock'
import { siteName, type Destination, type Inbound } from './receive'

export type Portion={ selected:boolean; quantity?:number|string; stock:number }
export type ReceiptRow={
  id:number; name:string; address:string; place:Place; total:number
  paid:Portion; unpaid:Portion; provider:string; included:boolean; added?:Destination
}

export function selectPart(part:Portion,enabled:boolean) {
  part.selected=enabled
  if(!enabled) part.quantity=undefined
}
export function amount(part:Portion){
  const n=Number(part.quantity)
  return part.selected && Number.isSafeInteger(n) && n>0?n:0
}
export function partError(part:Portion,attempted:boolean) {
  if(!part.selected || amount(part)) return ''
  if(part.quantity==='' || part.quantity===undefined) return attempted?'请输入入库数量':''
  return Number.isSafeInteger(Number(part.quantity))?'请输入大于 0 的整数':'数量过大，请核对后再填写'
}
export const selected=(row:ReceiptRow)=>row.paid.selected || row.unpaid.selected
export const subtotal=(row:ReceiptRow)=>amount(row.paid)+amount(row.unpaid)
export const incomplete=(row:ReceiptRow)=>!selected(row) || !!partError(row.paid,true) ||
  !!partError(row.unpaid,true) || (row.unpaid.selected && !lookup(row.provider))
export function clearRow(row:ReceiptRow) {
  selectPart(row.paid,false)
  selectPart(row.unpaid,false)
  row.provider=''
  row.included=false
}

export function useReceiptBatch(product:Sku, example:boolean, stepped:boolean){
  let seq=0
  function makeRow(name:string,place:Place,address:string,total=0,paid=0):ReceiptRow {
    return {id:++seq,name,address,place,total,included:false,provider:'',
      paid:{selected:false,stock:paid},unpaid:{selected:false,stock:total-paid}}
  }
  // Match the distribution view: one site may contain both kinds of inventory.
  const locations=distribution(describe(product).positions)[0].sites
  const rows=ref(locations.map(site=>makeRow(site.warehouse,site.first.place,site.first.address,site.total,
    site.rows.filter(row=>row.stockType===own).reduce((n,row)=>n+row.total,0))))
  const active=ref<number|undefined>(rows.value[0]?.id)
  const current=computed(()=>rows.value.find(row=>row.id===active.value))
  const draft=reactive({note:''})
  const chosen=computed(()=>rows.value.filter(row=>stepped?row.included:selected(row)||row.added))
  const paid=computed(()=>chosen.value.reduce((s,row)=>s+amount(row.paid),0))
  const unpaid=computed(()=>chosen.value.reduce((s,row)=>s+amount(row.unpaid),0))
  const sum=computed(()=>paid.value+unpaid.value)
  const overflow=computed(()=>!Number.isSafeInteger(count(product)+sum.value))
  const missing=computed(()=>chosen.value.find(incomplete))
  const hasUnpaid=computed(()=>chosen.value.some(row=>row.unpaid.selected))

  function add(destination:Destination) {
    const sites={...product.sites}
    for(const item of rows.value) if(item.added) sites[item.name]=item.added
    const name=siteName({...product,sites},destination)
    const row=makeRow(name,destination.place,destination.address)
    row.added=destination
    row.included=true
    rows.value.push(row)
    active.value=row.id
  }
  function remove(row:ReceiptRow) {
    if(!row.added) return clearRow(row)
    rows.value=rows.value.filter(item=>item.id!==row.id)
    if(active.value===row.id) active.value=rows.value[0]?.id
  }
  function receipts():Inbound[]{
    if(!chosen.value.length || missing.value || overflow.value) return []
    const entries:Inbound[]=[]
    for(const row of chosen.value) {
      const target=row.added??{warehouse:row.name}
      const note=draft.note.trim()
      if(row.paid.selected) entries.push({...target,note,purchase:'已购买',quantity:amount(row.paid),provider:''})
      if(row.unpaid.selected) entries.push({...target,note,purchase:'未购买',quantity:amount(row.unpaid),provider:row.provider})
    }
    return entries
  }

  // Only the comparison links seed a draft. Opening 入库 from the list starts blank.
  if(example && product.id==='C100826') {
    add({place:'装点猫仓库',site:'厦门周转仓',organisation:'',address:ownSites.装点猫仓库.厦门周转仓})
    for(const row of rows.value) {
      if(row.name==='泉州旗舰店') continue
      row.included=true
      const factory=row.name==='福建石材厂仓库'
      Object.assign(row.paid,{selected:true,quantity:row.name==='装点猫中心仓'?3:2})
      if(factory) {
        Object.assign(row.unpaid,{selected:true,quantity:3})
        row.provider='供应商/福建石材厂'
        active.value=row.id
      }
    }
    draft.note='本批到货分送三处'
  }
  return {rows,active,current,draft,chosen,paid,unpaid,sum,missing,overflow,hasUnpaid,add,remove,receipts}
}
