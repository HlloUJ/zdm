import { ref } from 'vue'
import type { Place } from './locations'
import { count, type Sku } from './stock'
import { siteName, type Destination } from './receive'

export type Portion={quantity?:number|string}
export type ReceiptRow={
  id:number; name:string; address:string; place:Place; total:number
  paid:Portion; unpaid:Portion; provider:string; added?:Destination
}

export function useReceiptBatch(product:Sku) {
  let seq=0
  function row(name:string,place:Place,address:string,total:number):ReceiptRow {
    return {id:++seq,name,address,place,total,paid:{},unpaid:{},provider:''}
  }
  const rows=ref(product.warehouses.filter(name=>product.directory.byRef.has(product.sites[name].ref)).map(name=>{
    const site=product.sites[name]!
    return row(name,site.place,site.address,count(product,bin=>bin.warehouse===name))
  }))
  const active=ref<number|undefined>(rows.value[0]?.id)
  function add(destination:Destination) {
    if (!product.directory.byRef.has(destination.ref) || rows.value.some(row=>
      (row.added?.ref ?? product.sites[row.name]?.ref)===destination.ref)) return
    const label=siteName(product,destination)
    let name=label
    for (let i=2; rows.value.some(item=>item.name===name); i++) name=label+' '+i
    const item=row(name,destination.place,destination.address,0)
    item.added=destination
    rows.value.push(item)
    active.value=item.id
  }
  function remove(item:ReceiptRow) {
    if (!item.added) return
    rows.value=rows.value.filter(r=>r.id!==item.id)
    if (active.value===item.id) active.value=rows.value.at(-1)?.id
  }
  return {rows,active,add,remove}
}
